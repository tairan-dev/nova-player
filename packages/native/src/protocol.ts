/**
 * 渲染进程 ↔ 主进程的原生播放协议。
 *
 * 单位约定：所有对外命令与事件使用秒；仅主进程内部与
 * CicadaPlayer.exe 通信时转换为毫秒。
 */

export const NATIVE_PLAYER_CHANNELS = {
  command: 'themelios:native-player:command',
  event: 'themelios:native-player:event',
} as const;

/** preload 注入到 window 的传输对象默认键名 */
export const NATIVE_PLAYER_GLOBAL = 'themeliosNative';

export interface NativeVideoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type NativePlayerCommand =
  | { type: 'attach' }
  | { type: 'load'; url: string; startTime?: number; autoplay?: boolean }
  /** 对象模式清单（MediaManifest JSON 文本），与 URL 二选一 */
  | { type: 'loadManifest'; manifest: string; startTime?: number; autoplay?: boolean }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; time: number }
  | { type: 'volume'; volume: number }
  | { type: 'muted'; muted: boolean }
  | { type: 'rate'; rate: number }
  | { type: 'loop'; loop: boolean }
  | { type: 'rect'; rect: NativeVideoRect | null }
  | { type: 'resize' }
  /** 清晰度切换：index 为原生 streamIndex；-1 表示自动（按实测码率选档） */
  | { type: 'quality'; index: number }
  /** 画面缩放模式（CicadaPlayer ScaleMode：0=FIT 1=CROP 2=EXTRACTTOFIT） */
  | { type: 'scaleMode'; value: number }
  /** 画面镜像（CicadaPlayer MirrorMode：0=不镜像 1=水平 2=垂直） */
  | { type: 'mirrorMode'; value: number }
  /** 画面旋转（CicadaPlayer RotateMode：0 / 90 / 180 / 270） */
  | { type: 'rotateMode'; value: number }
  /** 解码器偏好（CicadaPlayer DecoderType：0=硬解 1=软解） */
  | { type: 'decoder'; value: number }
  /** 播放器透传参数（CicadaSetOption） */
  | { type: 'option'; key: string; value: string }
  /** 截屏请求：结果经 host 的 captureScreen 事件回推（base64 PNG） */
  | { type: 'captureScreen' }
  | { type: 'detach' };

/** 原生媒体清单里的视频档位（对应 MediaInfo 的 StreamInfo） */
export interface NativeQualityStream {
  /** 原生 streamIndex（切档命令用） */
  index: number;
  width: number;
  height: number;
  /** 视频带宽（bps） */
  bandwidth: number;
  bitrate: number;
  /** 编码短名（H.264 / H.265 / AV1 / VP9 / MPEG-4 / MPEG-2，未知为空串） */
  codec: string;
}

export type NativePlayerHostMessage =
  | { name: 'prepared'; duration: number; width: number; height: number }
  | { name: 'position'; time: number }
  | { name: 'buffered'; time: number }
  | { name: 'play'; time: number }
  | { name: 'playing'; time: number }
  | { name: 'pause'; time: number }
  | { name: 'ended'; time: number }
  | { name: 'seeking'; time: number }
  | { name: 'seeked'; time: number }
  | { name: 'waiting' }
  | { name: 'canplay' }
  | { name: 'videoSize'; width: number; height: number }
  /** 媒体清单解析完成：全部视频档位 */
  | { name: 'mediaInfo'; streams: NativeQualityStream[]; totalBitrate: number }
  /** 当前选中的视频流（准备阶段/查询回执） */
  | { name: 'currentStream'; index: number }
  /** 切档完成：原生 streamIndex + 该档参数 */
  | {
      name: 'streamSwitch';
      index: number;
      width: number;
      height: number;
      bandwidth: number;
      bitrate: number;
      codec: string;
    }
  /** 每秒统计：渲染帧率 + 实测下载码率（bps） */
  | { name: 'stats'; fps: number; downloadSpeed: number }
  /** 下载码率变化（bps，与 stats 互补，事件到来更及时） */
  | { name: 'downloadSpeed'; value: number }
  /** 截屏结果（base64 PNG；原生 captureScreen 事件的唯一对外形态） */
  | { name: 'captureScreen'; data: string }
  | { name: 'error'; code?: number; message: string };

/** 渲染进程侧消费的传输接口（由 preload 实现并注入 window） */
export interface NativePlayerTransport {
  send(command: NativePlayerCommand): void;
  onEvent(handler: (message: NativePlayerHostMessage) => void): () => void;
}

const COMMAND_TYPES = new Set<NativePlayerCommand['type']>([
  'attach',
  'load',
  'loadManifest',
  'play',
  'pause',
  'seek',
  'volume',
  'muted',
  'rate',
  'loop',
  'rect',
  'resize',
  'quality',
  'scaleMode',
  'mirrorMode',
  'rotateMode',
  'decoder',
  'option',
  'captureScreen',
  'detach',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readRect(value: unknown): NativeVideoRect | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const x = readNumber(value.x);
  const y = readNumber(value.y);
  const width = readNumber(value.width);
  const height = readNumber(value.height);
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    return undefined;
  }
  return { x, y, width, height };
}

/** IPC 边界校验：只放行协议内命令，避免渲染层向主进程注入任意载荷 */
export function normalizeCommand(value: unknown): NativePlayerCommand | null {
  if (!isRecord(value)) return null;
  const type = value.type;
  if (typeof type !== 'string' || !COMMAND_TYPES.has(type as NativePlayerCommand['type'])) {
    return null;
  }

  switch (type as NativePlayerCommand['type']) {
    case 'attach':
      return { type: 'attach' };
    case 'play':
      return { type: 'play' };
    case 'pause':
      return { type: 'pause' };
    case 'resize':
      return { type: 'resize' };
    case 'detach':
      return { type: 'detach' };
    case 'load': {
      const url = value.url;
      if (typeof url !== 'string' || url.length === 0 || url.length > 8192) return null;
      const startTime = readNumber(value.startTime);
      const autoplay = typeof value.autoplay === 'boolean' ? value.autoplay : undefined;
      return { type: 'load', url, startTime, autoplay };
    }
    case 'loadManifest': {
      const manifest = value.manifest;
      if (typeof manifest !== 'string' || manifest.length === 0) return null;
      if (manifest.length > 4 * 1024 * 1024) return null;
      const startTime = readNumber(value.startTime);
      const autoplay = typeof value.autoplay === 'boolean' ? value.autoplay : undefined;
      return { type: 'loadManifest', manifest, startTime, autoplay };
    }
    case 'seek': {
      const time = readNumber(value.time);
      return time === undefined ? null : { type: 'seek', time: Math.max(0, time) };
    }
    case 'volume': {
      const volume = readNumber(value.volume);
      return volume === undefined
        ? null
        : { type: 'volume', volume: Math.min(1, Math.max(0, volume)) };
    }
    case 'muted':
      return typeof value.muted === 'boolean' ? { type: 'muted', muted: value.muted } : null;
    case 'rate': {
      const rate = readNumber(value.rate);
      return rate === undefined || rate <= 0 ? null : { type: 'rate', rate };
    }
    case 'loop':
      return typeof value.loop === 'boolean' ? { type: 'loop', loop: value.loop } : null;
    case 'rect': {
      const rect = readRect(value.rect);
      return rect === undefined ? null : { type: 'rect', rect };
    }
    case 'quality': {
      const index = readNumber(value.index);
      return index === undefined || !Number.isInteger(index) || index < -1
        ? null
        : { type: 'quality', index };
    }
    /*
     * 画面能力命令（比例 / 镜像 / 旋转 / 解码器）：数值直传原生枚举，
     * 由 bridge 侧按语义换算成具体枚举值，边界只做有限性校验。
     */
    case 'scaleMode': {
      const mode = readNumber(value.value);
      return mode === undefined || !Number.isInteger(mode) || mode < 0 || mode > 2
        ? null
        : { type: 'scaleMode', value: mode };
    }
    case 'mirrorMode': {
      const mode = readNumber(value.value);
      return mode === undefined || !Number.isInteger(mode) || mode < 0 || mode > 2
        ? null
        : { type: 'mirrorMode', value: mode };
    }
    case 'rotateMode': {
      const degrees = readNumber(value.value);
      return degrees === undefined ||
        (degrees !== 0 && degrees !== 90 && degrees !== 180 && degrees !== 270)
        ? null
        : { type: 'rotateMode', value: degrees };
    }
    case 'decoder': {
      const type = readNumber(value.value);
      return type === undefined || !Number.isInteger(type) || type < 0 || type > 1
        ? null
        : { type: 'decoder', value: type };
    }
    case 'option': {
      const key = value.key;
      const optionValue = value.value;
      if (typeof key !== 'string' || key.length === 0 || key.length > 128) return null;
      if (typeof optionValue !== 'string' || optionValue.length > 4096) return null;
      return { type: 'option', key, value: optionValue };
    }
    case 'captureScreen':
      return { type: 'captureScreen' };
    default:
      return null;
  }
}