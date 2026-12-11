/**
 * ============================================
 * MediaSurface 适配器
 * ============================================
 * - HTML5：直接包装 <video> 的时钟与事件
 * - Native：把宿主桥接的原生事件归一成媒体时钟，按事件锚点 + 时间外推
 *   提供平滑 currentTime（避免每帧跨进程查询）
 */

import type {
  MediaClock,
  MediaClockEvent,
  MediaRect,
  MediaSurface,
  NativeMediaBridge,
} from "../types/mediaSurface";

const CLOCK_EVENTS: readonly MediaClockEvent[] = [
  "play",
  "playing",
  "pause",
  "ended",
  "seeking",
  "seeked",
  "timeupdate",
  "loadedmetadata",
  "durationchange",
  "waiting",
  "canplay",
  "progress",
  "error",
];

/** 原生事件名归一：兼容 timeUpdate / TIME_UPDATE / timeupdate 等写法 */
const normalizeEventName = (name: string): MediaClockEvent | null => {
  const key = name.replace(/[_\s-]/g, "").toLowerCase();
  switch (key) {
    case "timeupdate":
      return "timeupdate";
    case "durationchange":
      return "durationchange";
    case "loadedmetadata":
      return "loadedmetadata";
    case "canplay":
    case "canplaythrough":
      return "canplay";
    default: {
      const matched = CLOCK_EVENTS.find((event) => event === key);
      return matched ?? null;
    }
  }
};

const readNumber = (payload: unknown, key: "time" | "duration"): number | null => {
  if (typeof payload === "number" && Number.isFinite(payload)) return payload;
  if (payload && typeof payload === "object") {
    const value = (payload as Record<string, unknown>)[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
};

/** 创建 HTML5 媒体表面（默认路径，video 元素是时钟与画面的唯一来源） */
export function createVideoMediaSurface(video: HTMLVideoElement): MediaSurface {
  const clock: MediaClock = {
    kind: "html5",
    getCurrentTime: () => video.currentTime,
    getDuration: () => (Number.isFinite(video.duration) ? video.duration : 0),
    isPaused: () => video.paused,
    getPlaybackRate: () => video.playbackRate,
    on: (type, handler) => {
      const listener = (): void => handler();
      video.addEventListener(type, listener);
      return () => video.removeEventListener(type, listener);
    },
  };

  return {
    clock,
    getVideoElement: () => video,
    getContentRect: (): MediaRect | null => {
      const rect = video.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0
        ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
        : null;
    },
  };
}

/**
 * 创建原生媒体表面
 *
 * 时间策略：
 * - 收到 timeupdate / seeked / play / pause 时以原生时间为锚点；
 * - 播放中按 `锚点时间 + 墙钟增量 × 倍速` 外推，保证弹幕逐帧平滑；
 * - 宿主若实现 getCurrentTime()，锚点更新时优先采用。
 */
export function createNativeMediaSurface(
  bridge: NativeMediaBridge,
  getRect: () => MediaRect | null = () => null,
): MediaSurface {
  const listeners = new Map<MediaClockEvent, Set<(payload?: unknown) => void>>();
  const unsubscribers: Array<() => void> = [];

  let anchorTime = 0;
  let anchorWall = 0;
  let playing = false;
  let rate = 1;
  let duration = 0;

  const now = (): number =>
    typeof performance !== "undefined" ? performance.now() : Date.now();

  const readBridgeTime = (): number | null => {
    const time = bridge.getCurrentTime?.();
    return typeof time === "number" && Number.isFinite(time) ? time : null;
  };

  const readBridgeDuration = (): number | null => {
    const value = bridge.getDuration?.();
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };

  const readBridgeRate = (): number | null => {
    const value = bridge.getPlaybackRate?.();
    return typeof value === "number" && value > 0 ? value : null;
  };

  const reanchor = (time: number | null): void => {
    const next = time ?? readBridgeTime() ?? currentTime();
    anchorTime = Math.max(0, next);
    anchorWall = now();
  };

  const currentTime = (): number => {
    if (!playing) return anchorTime;
    const elapsed = (now() - anchorWall) / 1000;
    const time = anchorTime + elapsed * rate;
    return duration > 0 ? Math.min(time, duration) : time;
  };

  const emit = (type: MediaClockEvent, payload?: unknown): void => {
    const set = listeners.get(type);
    if (!set) return;
    for (const handler of set) handler(payload);
  };

  const applyBridgeState = (): void => {
    const bridgePaused = bridge.isPaused?.();
    if (typeof bridgePaused === "boolean") playing = !bridgePaused;
    const bridgeRate = readBridgeRate();
    if (bridgeRate !== null) rate = bridgeRate;
    const bridgeDuration = readBridgeDuration();
    if (bridgeDuration !== null) duration = bridgeDuration;
  };

  const dispatch = (type: MediaClockEvent, payload?: unknown): void => {
    switch (type) {
      case "play":
        applyBridgeState();
        playing = true;
        reanchor(readNumber(payload, "time"));
        break;
      case "playing":
        playing = true;
        reanchor(readNumber(payload, "time"));
        break;
      case "pause":
      case "ended":
        reanchor(readNumber(payload, "time"));
        playing = false;
        break;
      case "timeupdate":
        reanchor(readNumber(payload, "time"));
        break;
      // progress 携带的是缓冲位置而非播放位置，重锚点会把时钟拉向文件尾部
      case "progress":
        break;
      case "seeking":
        reanchor(readNumber(payload, "time"));
        break;
      case "seeked":
        reanchor(readNumber(payload, "time"));
        playing = typeof bridge.isPaused?.() === "boolean" ? !bridge.isPaused!() : playing;
        break;
      case "loadedmetadata":
      case "durationchange": {
        const nextDuration =
          readNumber(payload, "duration") ?? readBridgeDuration();
        if (nextDuration !== null) duration = nextDuration;
        reanchor(readNumber(payload, "time"));
        break;
      }
      default:
        break;
    }
    emit(type, payload);
  };

  for (const event of CLOCK_EVENTS) {
    const unsubscribe = bridge.on(event, (payload) => dispatch(event, payload));
    if (typeof unsubscribe === "function") unsubscribers.push(unsubscribe);
  }

  // 宿主若用其它大小写的事件名上报，再补一层归一订阅
  for (const raw of ["timeUpdate", "durationChange", "loadedMetadata", "canPlay"]) {
    const type = normalizeEventName(raw);
    if (!type) continue;
    const unsubscribe = bridge.on(raw, (payload) => dispatch(type, payload));
    if (typeof unsubscribe === "function") unsubscribers.push(unsubscribe);
  }

  applyBridgeState();
  const initialTime = readBridgeTime();
  if (initialTime !== null) anchorTime = initialTime;
  anchorWall = now();

  const clock: MediaClock = {
    kind: "native",
    getCurrentTime: currentTime,
    getDuration: () => duration || readBridgeDuration() || 0,
    isPaused: () => !playing,
    getPlaybackRate: () => rate,
    on: (type, handler) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(handler);
      return () => set?.delete(handler);
    },
  };

  return {
    clock,
    getVideoElement: () => null,
    getContentRect: getRect,
    dispose: (): void => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      unsubscribers.length = 0;
      listeners.clear();
    },
  };
}
