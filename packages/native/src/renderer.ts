import type {
  MediaRect,
  NativeMediaBridge,
  NativePlaybackStats,
  NativeQualityLevel,
  NativeQualityMode,
} from 'nova-video-player';
import {
  NATIVE_PLAYER_GLOBAL,
  type NativePlayerHostMessage,
  type NativePlayerTransport,
  type NativeQualityStream,
} from './protocol';

type BridgeEventHandler = (payload?: unknown) => void;

/**
 * 将宿主注入的 IPC 传输包装成播放器消费的 NativeMediaBridge。
 *
 * 时间/时长/分辨率全部来自主进程推送的锚点事件，读取接口保持同步，
 * 供 MediaClock 每帧直接读取，避免渲染层跨进程轮询。
 */
export function createNativeMediaBridge(
  transport: NativePlayerTransport,
): NativeMediaBridge {
  const handlers = new Map<string, Set<BridgeEventHandler>>();
  const unsubscribers: Array<() => void> = [];

  let duration = 0;
  let position = 0;
  let width = 0;
  let height = 0;
  let paused = true;
  let rate = 1;
  let volume = 1;
  let muted = false;
  let prepared = false;
  let pendingPlay = false;
  let destroyed = false;

  /** 媒体清单解析出的全部视频档位（按高度/带宽降序） */
  let streams: NativeQualityStream[] = [];
  /** 当前生效档位（原生 streamIndex，-1 未知） */
  let currentIndex = -1;
  /** 清单总码率（bps） */
  let totalBitrate = 0;
  /** 缓冲区末端（秒） */
  let bufferedEnd = 0;
  /** 最近一次 1Hz 统计（fps / 实测下载速度，bps） */
  let fps = 0;
  let downloadSpeed = 0;

  const buildQualities = (): NativeQualityLevel[] =>
    streams.map((stream) => ({
      id: String(stream.index),
      label:
        stream.height > 0
          ? `${stream.height}P`
          : stream.codec || `档位 ${stream.index}`,
      width: stream.width,
      height: stream.height,
      bitrate: stream.bandwidth || stream.bitrate,
      ...(stream.codec ? { codec: stream.codec } : {}),
    }));

  const qualityMode = (): NativeQualityMode => {
    if (streams.length <= 1) return streams.length === 1 ? 'static' : 'none';
    return 'adaptive';
  };

  const currentStream = (): NativeQualityStream | undefined =>
    streams.find((stream) => stream.index === currentIndex);

  const bufferAhead = (): number => Math.max(0, bufferedEnd - position);

  const emit = (type: string, payload?: unknown): void => {
    const set = handlers.get(type);
    if (!set) return;
    for (const handler of set) handler(payload);
  };

  const send = (command: Parameters<NativePlayerTransport['send']>[0]): void => {
    if (!destroyed) {
      transport.send(command);
    }
  };

  const handleMessage = (message: NativePlayerHostMessage): void => {
    switch (message.name) {
      case 'prepared':
        duration = message.duration;
        width = message.width;
        height = message.height;
        prepared = true;
        emit('loadedmetadata', { duration });
        emit('durationchange', { duration });
        emit('canplay');
        if (pendingPlay) {
          pendingPlay = false;
          send({ type: 'play' });
        }
        break;
      case 'position':
        position = message.time;
        emit('timeupdate', { time: message.time });
        break;
      case 'buffered':
        bufferedEnd = Math.max(bufferedEnd, message.time);
        emit('progress', { time: message.time });
        break;
      case 'play':
      case 'playing':
        paused = false;
        position = message.time;
        emit(message.name, { time: message.time });
        break;
      case 'pause':
        paused = true;
        position = message.time;
        emit('pause', { time: message.time });
        break;
      case 'ended':
        paused = true;
        position = message.time;
        emit('ended', { time: message.time });
        break;
      case 'seeking':
      case 'seeked':
        position = message.time;
        emit(message.name, { time: message.time });
        break;
      case 'waiting':
      case 'canplay':
        emit(message.name);
        break;
      case 'videoSize':
        width = message.width;
        height = message.height;
        break;
      case 'mediaInfo':
        streams = [...message.streams].sort(
          (a, b) => b.height - a.height || b.bandwidth - a.bandwidth,
        );
        totalBitrate = message.totalBitrate;
        emit('qualitieschange', {
          qualities: buildQualities(),
          mode: qualityMode(),
        });
        break;
      case 'currentStream':
        if (message.index >= 0) {
          currentIndex = message.index;
          emit('currentquality', {
            quality: String(message.index),
            index: message.index,
          });
        }
        break;
      case 'streamSwitch': {
        currentIndex = message.index;
        const level = buildQualities().find(
          (item) => item.id === String(message.index),
        );
        emit('qualityswitch', {
          quality: String(message.index),
          label: level?.label,
          width: message.width,
          height: message.height,
          bitrate: message.bandwidth || message.bitrate,
          codec: message.codec,
        });
        break;
      }
      case 'stats':
        fps = message.fps;
        downloadSpeed = message.downloadSpeed;
        break;
      case 'downloadSpeed':
        if (message.value > 0) downloadSpeed = message.value;
        break;
      case 'captureScreen':
        emit('captureScreen', message.data);
        break;
      case 'error':
        emit('error', { code: message.code, message: message.message });
        break;
      default:
        break;
    }
  };

  unsubscribers.push(transport.onEvent(handleMessage));

  /** 订阅桥事件（对象方法 on 与内部截图等待共用同一实现） */
  const subscribe = (
    event: string,
    handler: BridgeEventHandler,
  ): (() => void) => {
    let set = handlers.get(event);
    if (!set) {
      set = new Set();
      handlers.set(event, set);
    }
    set.add(handler);
    return () => set?.delete(handler);
  };

  return {
    play(): void {
      if (prepared) send({ type: 'play' });
      else pendingPlay = true;
    },
    pause(): void {
      pendingPlay = false;
      send({ type: 'pause' });
    },
    seek(time: number): void {
      position = Math.max(0, time);
      send({ type: 'seek', time: position });
    },
    setVolume(nextVolume: number): void {
      volume = Math.min(1, Math.max(0, nextVolume));
      emit('volumechange', { volume, muted });
      send({ type: 'volume', volume });
    },
    setMuted(nextMuted: boolean): void {
      muted = nextMuted;
      emit('volumechange', { volume, muted });
      send({ type: 'muted', muted });
    },
    setPlaybackRate(nextRate: number): void {
      if (nextRate <= 0) return;
      rate = nextRate;
      emit('ratechange', rate);
      send({ type: 'rate', rate });
    },
    setLoop(loop: boolean): void {
      send({ type: 'loop', loop });
    },
    load(source): void {
      duration = 0;
      position = Math.max(0, source.startTime ?? 0);
      prepared = false;
      pendingPlay = false;
      streams = [];
      currentIndex = -1;
      totalBitrate = 0;
      bufferedEnd = 0;
      fps = 0;
      downloadSpeed = 0;
      emit('loadstart');
      emit('qualitieschange', { qualities: [], mode: 'none' });
      const trimmed = source.url.trim();
      if (trimmed.startsWith('{')) {
        /* 对象模式：源的 src 直接就是 MediaManifest JSON 文本 */
        send({
          type: 'loadManifest',
          manifest: trimmed,
          startTime: source.startTime,
          autoplay: source.autoplay,
        });
        return;
      }
      send({
        type: 'load',
        url: source.url,
        startTime: source.startTime,
        autoplay: source.autoplay,
      });
    },
    getCurrentTime(): number {
      return position;
    },
    getDuration(): number {
      return duration;
    },
    isPaused(): boolean {
      return paused;
    },
    getPlaybackRate(): number {
      return rate;
    },
    getVideoSize(): { width: number; height: number } | null {
      return width > 0 && height > 0 ? { width, height } : null;
    },
    getQualities(): NativeQualityLevel[] {
      return buildQualities();
    },
    getQualityMode(): NativeQualityMode {
      return qualityMode();
    },
    getCurrentQuality(): string {
      return currentIndex >= 0 ? String(currentIndex) : '';
    },
    setQuality(quality: string): void {
      if (quality === 'auto') {
        send({ type: 'quality', index: -1 });
        return;
      }
      const index = Number(quality);
      if (!Number.isInteger(index) || index < 0) return;
      if (!streams.some((stream) => stream.index === index)) return;
      send({ type: 'quality', index });
    },
    /** 画面镜像：true 走水平镜像，false 关闭（MirrorMode: 0=无 1=水平 2=垂直） */
    setMirror(mirror: boolean): void {
      send({ type: 'mirrorMode', value: mirror ? 1 : 0 });
    },
    /** 画面旋转：原生 RotateMode 取值 0 / 90 / 180 / 270 */
    setRotation(degrees: number): void {
      if (degrees !== 0 && degrees !== 90 && degrees !== 180 && degrees !== 270) return;
      send({ type: 'rotateMode', value: degrees });
    },
    /** 画面缩放模式：0=FIT 1=CROP 2=EXTRACTTOFIT */
    setScaleMode(mode: number): void {
      if (!Number.isInteger(mode) || mode < 0 || mode > 2) return;
      send({ type: 'scaleMode', value: mode });
    },
    /** 解码器偏好：DecoderType 0=硬解 1=软解 */
    setDecoder(type: 'hardware' | 'software'): void {
      send({ type: 'decoder', value: type === 'software' ? 1 : 0 });
    },
    /** 透传播放器参数（CicadaSetOption） */
    setOption(key: string, value: string): void {
      if (key.length === 0) return;
      send({ type: 'option', key, value });
    },
    /**
     * 截屏：下发 captureScreen 命令，等待原生回推的 base64 PNG。
     *
     * 原生截图是异步事件（不是请求-应答），这里用一次性监听 + 超时兜底，
     * 避免调用方永远挂着 Promise。
     */
    captureScreen(): Promise<string | null> {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (value: string | null): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          off();
          resolve(value);
        };
        const off = subscribe('captureScreen', (payload) => {
          finish(typeof payload === 'string' && payload.length > 0 ? payload : null);
        });
        const timer = setTimeout(() => finish(null), 3000);
        send({ type: 'captureScreen' });
      });
    },
    getPlaybackStats(): NativePlaybackStats {
      const stream = currentStream();
      const videoBitrate = stream ? stream.bandwidth || stream.bitrate : 0;
      return {
        fps,
        downloadSpeed,
        totalBitrate: totalBitrate || videoBitrate,
        videoBitrate,
        audioBitrate: 0,
        bufferAhead: bufferAhead(),
        width,
        height,
      };
    },
    on(event: string, handler: BridgeEventHandler): () => void {
      return subscribe(event, handler);
    },
    setVideoRect(rect: MediaRect | null): void {
      send({ type: 'rect', rect });
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
      unsubscribers.length = 0;
      handlers.clear();
      transport.send({ type: 'detach' });
    },
  };
}

/** 读取 preload 注入的传输对象；纯 Web 环境下返回 null，播放器自动走 HTML5 路径 */
export function getNativePlayerTransport(
  key: string = NATIVE_PLAYER_GLOBAL,
  target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): NativePlayerTransport | null {
  const candidate = target[key];
  if (candidate === null || typeof candidate !== 'object') return null;
  const record = candidate as Record<string, unknown>;
  if (typeof record.send !== 'function' || typeof record.onEvent !== 'function') {
    return null;
  }
  return candidate as NativePlayerTransport;
}