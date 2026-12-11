/**
 * ============================================
 * MediaSurface：媒体时钟 / 画面能力抽象
 * ============================================
 * UI 与插件只依赖该抽象获取播放时间、暂停态和画面能力，
 * 不直接假设背后一定存在 HTMLVideoElement。
 *
 * 两种实现：
 * - HTML5：由 <video> 直接提供时钟与事件（默认路径）
 * - Native：由宿主注入的 NativeMediaBridge（CicadaPlayer / N-API 等）提供，
 *   时钟按原生事件锚点 + RAF 外推，避免每帧跨进程查询
 */

/** 媒体时钟事件（语义与 HTMLMediaElement 同名事件对齐） */
export type MediaClockEvent =
  | "play"
  | "playing"
  | "pause"
  | "ended"
  | "seeking"
  | "seeked"
  | "timeupdate"
  | "loadedmetadata"
  | "durationchange"
  | "waiting"
  | "canplay"
  | "progress"
  | "error";

/** 媒体时钟：弹幕 / 字幕等时间轴消费方的最小依赖 */
export interface MediaClock {
  readonly kind: "html5" | "native";
  /** 当前播放时间（秒） */
  getCurrentTime(): number;
  /** 总时长（秒）；未知返回 0 */
  getDuration(): number;
  /** 是否处于暂停态 */
  isPaused(): boolean;
  /** 播放倍速 */
  getPlaybackRate(): number;
  /** 订阅时钟事件，返回取消订阅函数 */
  on(type: MediaClockEvent, handler: (payload?: unknown) => void): () => void;
}

/** 媒体画面能力（逐帧算法 / 音频采集等可选能力） */
export interface MediaSurface {
  readonly clock: MediaClock;
  /** 可取帧的 video 元素；原生后端返回 null 时相关增强能力需降级 */
  getVideoElement(): HTMLVideoElement | null;
  /** 视频内容区在宿主窗口内的 CSS 像素矩形（原生窗口定位用） */
  getContentRect(): MediaRect | null;
  /** 释放底层订阅（原生桥接用；HTML5 路径为空实现） */
  dispose?(): void;
}

/** 视频内容区矩形（CSS 像素，相对宿主窗口内容区左上角） */
export interface MediaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 原生清晰度档位（与 StreamQualityLevel 字段对齐，供清晰度面板直接消费） */
export interface NativeQualityLevel {
  /** 档位 id：原生 streamIndex 字符串（自动档为 'auto'） */
  id: string;
  label: string;
  width: number;
  height: number;
  /** 码率（bps） */
  bitrate: number;
  /** 视频编码短名（AVC / HEVC / AV1 / VP9 …） */
  codec?: string;
  /** 是否为自动档 */
  isAuto?: boolean;
}

/** 原生清晰度能力：单档 / 多档静态 / 自适应（自动选档） */
export type NativeQualityMode = "none" | "static" | "adaptive";

/** 原生播放统计快照（码率与速度单位均为 bps，缓冲单位为秒） */
export interface NativePlaybackStats {
  fps: number;
  downloadSpeed: number;
  totalBitrate: number;
  videoBitrate: number;
  audioBitrate: number;
  bufferAhead: number;
  width: number;
  height: number;
}

/**
 * 原生播放桥
 *
 * 由 Electron preload / N-API 在宿主侧实现并注入 PlayerConfig.native。
 * 播放器只通过该契约控制原生进程，不感知 IPC / 子窗口实现。
 */
export interface NativeMediaBridge {
  play(): void | Promise<void>;
  pause(): void;
  seek(time: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(rate: number): void;
  setLoop?(loop: boolean): void;
  /** 换源；宿主负责把 URL / 媒体标识交给原生播放器 */
  load?(source: { url: string; startTime?: number; autoplay?: boolean }): void;

  /** 原生侧当前时间（可选；缺省时播放器按事件锚点外推） */
  getCurrentTime?(): number;
  getDuration?(): number;
  isPaused?(): boolean;
  getPlaybackRate?(): number;
  /** 视频像素尺寸（写入统计面板 / 布局计算） */
  getVideoSize?(): { width: number; height: number } | null;

  /** 媒体解析完成后的全部视频档位 */
  getQualities?(): NativeQualityLevel[];
  /** 清晰度能力（多档且支持自动选档时为 'adaptive'） */
  getQualityMode?(): NativeQualityMode;
  /** 当前生效档位 id（原生 streamIndex 字符串；未知为空串） */
  getCurrentQuality?(): string;
  /** 切换档位：档位 id 或 'auto'（按实测码率自动选档） */
  setQuality?(quality: string): void;
  /** 画面镜像（true=水平镜像；原生后端走 mirrorMode 命令） */
  setMirror?(mirror: boolean): void;
  /** 画面旋转角度（0 / 90 / 180 / 270；原生后端走 rotateMode 命令） */
  setRotation?(degrees: number): void;
  /** 画面缩放模式（0=FIT 1=CROP 2=EXTRACTTOFIT，对应 ScaleMode） */
  setScaleMode?(mode: number): void;
  /** 解码器偏好（'hardware' | 'software'，对应 DecoderType） */
  setDecoder?(type: "hardware" | "software"): void;
  /** 透传播放器参数（CicadaSetOption / 等价键值配置） */
  setOption?(key: string, value: string): void;
  /** 请求截屏：返回 base64 PNG（无原生支持 / 超时返回 null） */
  captureScreen?(): Promise<string | null>;
  /** 播放统计快照（fps / 实测下载码率 / 当前档位码率 / 缓冲秒数） */
  getPlaybackStats?(): NativePlaybackStats;

  /**
   * 订阅原生事件；事件名使用 MediaClockEvent / 原生播放器的同名事件，
   * payload 允许为数值或 `{ time }` / `{ duration }` 结构。
   */
  on(event: string, handler: (payload?: unknown) => void): () => void;

  /**
   * 上报视频内容区矩形（CSS 像素，相对宿主窗口内容区）；
   * null 表示隐藏原生画面（最小化 / 离开播放页）
   */
  setVideoRect?(rect: MediaRect | null): void;

  destroy?(): void;
}

/**
 * 播放统计快照（信息面板动态行 + 曲线图统一数据源）
 *
 * Web（HTML5 / 流媒体插件）与原生后端各自填充；播放器保证字段完整，
 * 未知数值统一为 0，避免面板出现假数据。
 */
export interface PlaybackStatsSnapshot {
  /** 播放器类型展示名（CicadaPlayer / DashPlayer / HlsPlayer / FlvPlayer / HTML5） */
  playerType: string;
  /** 媒体 / 协议类型展示名（DASH / HLS / FLV / MP4） */
  mediaType: string;
  /** 视频编码短名（AVC / HEVC / AV1 / VP9 …，未知为空串） */
  videoCodec: string;
  /** 音频编码展示名（未知为空串） */
  audioCodec: string;
  width: number;
  height: number;
  /** 视频码率（bps） */
  videoBitrate: number;
  /** 音频码率（bps） */
  audioBitrate: number;
  /** 总码率（bps） */
  totalBitrate: number;
  /** 实际渲染帧率 */
  fps: number;
  /** 缓存领先播放位置的秒数 */
  bufferAhead: number;
  /** 实测下载速度（bps） */
  downloadSpeed: number;
  /** 媒体 Host（URL 主机名，无法解析为空串） */
  host: string;
}
