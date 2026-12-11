import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
  NATIVE_PLAYER_CHANNELS,
  normalizeCommand,
  type NativePlayerHostMessage,
  type NativeQualityStream,
  type NativeVideoRect,
} from './protocol';

const PlayerStatus = {
  PLAYING: 5,
  PAUSED: 6,
  STOPPED: 7,
  COMPLETION: 8,
  ERROR: 99,
} as const;

const DecoderType = {
  HARDWARE: 0,
  SOFTWARE: 1,
} as const;

const QUERY_TIMEOUT_MS = 2000;

export interface NativePlayerHostOptions {
  /** CicadaPlayer.exe 绝对路径 */
  exePath: string;
  /** 追加到 exe 的参数（通常为空；需要配置时传 ['--opts', '...']） */
  args?: readonly string[];
  decoder?: 'hardware' | 'software';
  /** 返回宿主窗口所在显示器的 scaleFactor（分栏区域贴合的像素换算） */
  getScaleFactor?: () => number;
  logger?: (line: string) => void;
}

/** 主进程侧需要的窗口能力（Electron BrowserWindow 结构兼容） */
export interface NativeHostWindow {
  getNativeWindowHandle(): Buffer;
  isDestroyed?(): boolean;
  on(event: string, listener: () => void): unknown;
  removeListener?(event: string, listener: () => void): unknown;
}

interface NumberQuery {
  field: string;
  resolve: (value: number) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface ResolutionQuery {
  resolve: (value: [number, number]) => void;
  timer: ReturnType<typeof setTimeout>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** ffmpeg 数据源不认 file:// URL，本地文件必须转裸路径 */
export function toNativeSource(url: string): string {
  if (!url.startsWith('file:')) return url;
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
  } catch {
    return url;
  }
}

/**
 * CicadaPlayer.exe 的宿主封装。
 *
 * 播放器运行在独立进程，本类经 stdin/stdout JSON 行协议收发命令与事件；
 * 渲染子窗口由 exe 跨进程 SetParent 挂到宿主窗口树底部，网页透明区域
 * 即原生画面。事件名对外归一为 NativePlayerHostMessage（秒为单位）。
 */
export class NativePlayerHost {
  private readonly options: NativePlayerHostOptions;
  private child: ChildProcessWithoutNullStreams | null = null;
  private lineBuffer = '';
  private nextQueryId = 1;
  private readonly numberQueries = new Map<number, NumberQuery>();
  private readonly resolutionQueries = new Map<number, ResolutionQuery>();
  private readonly handlers = new Set<(message: NativePlayerHostMessage) => void>();
  private attachedWindow: NativeHostWindow | null = null;
  private attachedListeners: Array<{ event: string; listener: () => void }> = [];
  private surfaceAttached = false;
  /** 最近一次页面上报的视频区域（CSS 逻辑像素），null 表示全客户区贴合 */
  private lastVideoRect: NativeVideoRect | null = null;
  private lastPositionMs = 0;
  private endedEmitted = false;
  private disposed = false;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: NativePlayerHostOptions) {
    this.options = options;
  }

  private log(line: string): void {
    this.options.logger?.(line);
  }

  onEvent(handler: (message: NativePlayerHostMessage) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /** 把原生渲染子窗口挂到宿主窗口（幂等；窗口变化时重新挂载） */
  attachWindow(win: NativeHostWindow): void {
    if (this.disposed) return;
    if (this.attachedWindow === win && this.surfaceAttached) {
      this.updateRenderWindow();
      return;
    }

    this.detachWindow();
    this.ensureProcess();

    const handle = win.getNativeWindowHandle();
    if (handle.length < 8) {
      this.log('[nova-native] invalid native window handle');
      return;
    }
    this.attachedWindow = win;
    this.surfaceAttached = true;

    const hwnd = Number(handle.readBigUInt64LE(0) & 0xffffffffn);
    this.send({ cmd: 'setSurface', hostHwnd: hwnd });
    const decoder =
      this.options.decoder === 'software' ? DecoderType.SOFTWARE : DecoderType.HARDWARE;
    this.send({ cmd: 'decoder', type: decoder });

    const sync = (): void => this.scheduleResize();
    for (const event of [
      'resize',
      'resized',
      'maximize',
      'unmaximize',
      'enter-full-screen',
      'leave-full-screen',
      'minimize',
      'restore',
      'show',
    ]) {
      win.on(event, sync);
      this.attachedListeners.push({ event, listener: sync });
    }
    this.scheduleResize();
    // 重挂后按已记录的视频区域重贴（页面 reload 场景：渲染层随后会上报新 rect）
    this.applySurfaceRect();
  }

  /** 解绑渲染子窗口（页面卸载 / 切回纯 Web 时调用） */
  detachWindow(): void {
    const win = this.attachedWindow;
    if (win) {
      for (const { event, listener } of this.attachedListeners) {
        win.removeListener?.(event, listener);
      }
    }
    this.attachedListeners = [];
    this.attachedWindow = null;
    if (this.surfaceAttached) {
      this.send({ cmd: 'detachSurface' });
      this.surfaceAttached = false;
    }
  }

  /** 宿主尺寸变化后的兜底贴合（exe 内 WinEventHook 之外的显式路径） */
  updateRenderWindow(): void {
    if (this.surfaceAttached) this.send({ cmd: 'resizeSurface' });
  }

  /**
   * 页面上报的视频区域（分栏布局：左播放器右面板）。
   * rect 为客户区相对 CSS 逻辑像素（renderer 层 getBoundingClientRect），
   * 换算成子窗口物理像素后交 exe 贴合；null 恢复全客户区贴合。
   */
  setSurfaceRect(rect: NativeVideoRect | null): void {
    this.lastVideoRect = rect;
    this.applySurfaceRect();
  }

  private applySurfaceRect(): void {
    if (!this.surfaceAttached) return;
    const rect = this.lastVideoRect;
    if (rect && rect.width > 0 && rect.height > 0) {
      // Windows 子窗口坐标为物理像素：CSS 逻辑像素 × 所在显示器 scaleFactor
      // （由宿主注入，包本身保持零 Electron 依赖）
      const scale = this.options.getScaleFactor?.() ?? 1;
      this.send({
        cmd: 'setSurfaceRect',
        x: Math.max(0, Math.round(rect.x * scale)),
        y: Math.max(0, Math.round(rect.y * scale)),
        width: Math.round(rect.width * scale),
        height: Math.round(rect.height * scale),
      });
    } else {
      this.send({ cmd: 'setSurfaceRect' });
    }
  }

  load(url: string, options: { startTime?: number; autoplay?: boolean } = {}): void {
    this.ensureProcess();
    this.endedEmitted = false;
    this.lastPositionMs = Math.max(0, Math.round((options.startTime ?? 0) * 1000));
    this.send({ cmd: 'load', url: toNativeSource(url) });
  }

  /** 对象模式加载：MediaManifest JSON 文本直接下发，不经本地路径转换 */
  loadManifest(
    manifest: string,
    options: { startTime?: number; autoplay?: boolean } = {},
  ): void {
    this.ensureProcess();
    this.endedEmitted = false;
    this.lastPositionMs = Math.max(0, Math.round((options.startTime ?? 0) * 1000));
    this.send({ cmd: 'loadManifest', manifest });
  }

  play(): void {
    this.ensureProcess();
    this.send({ cmd: 'play' });
  }

  pause(): void {
    this.send({ cmd: 'pause' });
  }

  stop(): void {
    this.send({ cmd: 'stop' });
  }

  seek(timeSeconds: number): void {
    const position = Math.max(0, Math.round(timeSeconds * 1000));
    this.lastPositionMs = position;
    this.endedEmitted = false;
    this.send({ cmd: 'seek', position, accurate: true });
  }

  setVolume(volume: number): void {
    this.send({ cmd: 'volume', value: Math.min(1, Math.max(0, volume)) });
  }

  setMuted(muted: boolean): void {
    this.send({ cmd: 'mute', flag: muted });
  }

  setPlaybackRate(rate: number): void {
    if (rate > 0) this.send({ cmd: 'speed', value: rate });
  }

  setLoop(loop: boolean): void {
    this.send({ cmd: 'loop', flag: loop });
  }

  /** 切换视频清晰度：index 为原生 streamIndex；-1 表示按实测码率自动选档 */
  selectTrack(index: number): void {
    if (!Number.isInteger(index) || index < -1) return;
    this.send({ cmd: 'selectTrack', index });
  }

  /**
   * 画面缩放模式（CicadaPlayer ScaleMode）
   * @param mode - 0=FIT（完整显示） 1=CROP（裁剪填满） 2=EXTRACTTOFIT
   */
  setScaleMode(mode: number): void {
    if (!Number.isInteger(mode) || mode < 0 || mode > 2) return;
    this.send({ cmd: 'scaleMode', value: mode });
  }

  /**
   * 画面镜像（CicadaPlayer MirrorMode）
   * @param mode - 0=不镜像 1=水平镜像 2=垂直镜像
   */
  setMirrorMode(mode: number): void {
    if (!Number.isInteger(mode) || mode < 0 || mode > 2) return;
    this.send({ cmd: 'mirrorMode', value: mode });
  }

  /**
   * 画面旋转（CicadaPlayer RotateMode）
   * @param degrees - 0 / 90 / 180 / 270
   */
  setRotateMode(degrees: number): void {
    if (degrees !== 0 && degrees !== 90 && degrees !== 180 && degrees !== 270) return;
    this.send({ cmd: 'rotateMode', value: degrees });
  }

  /**
   * 解码器偏好（CicadaPlayer DecoderType）
   * @param type - 0=硬解 1=软解
   */
  setDecoderType(type: number): void {
    if (!Number.isInteger(type) || type < 0 || type > 1) return;
    this.send({ cmd: 'decoder', type });
  }

  /** 透传播放器参数（CicadaSetOption） */
  setOption(key: string, value: string): void {
    if (key.length === 0) return;
    this.send({ cmd: 'option', key, value });
  }

  /** 请求原生侧截屏，结果经 onCapture 回调返回 */
  onCapture(handler: (buffer: Buffer) => void): () => void {
    this.captureHandlers.add(handler);
    return () => this.captureHandlers.delete(handler);
  }

  captureScreen(): void {
    this.send({ cmd: 'captureScreen' });
  }

  dispose(): void {
    if (this.disposed) return;

    /*
     * 顺序有要求：detachSurface / exit 必须在 disposed 置位前下发
     * （send 会拒绝已销毁实例）。随后 stdin EOF 兜底，1.5s 未退出则强杀。
     */
    this.detachWindow();
    const child = this.child;
    this.child = null;

    if (child && child.exitCode === null) {
      try {
        if (child.stdin.writable) {
          child.stdin.write(`${JSON.stringify({ cmd: 'exit' })}\n`);
        }
        child.stdin.end();
      } catch {
        /* 进程已消失：退出路径无需上报 */
      }
      setTimeout(() => {
        if (child.exitCode === null) child.kill();
      }, 1500);
    }

    this.disposed = true;
    if (this.resizeTimer !== null) {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    this.lineBuffer = '';
    this.rejectPending();
    this.handlers.clear();
    this.captureHandlers.clear();
  }

  private readonly captureHandlers = new Set<(buffer: Buffer) => void>();

  private scheduleResize(): void {
    if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null;
      this.updateRenderWindow();
    }, 30);
  }

  private emit(message: NativePlayerHostMessage): void {
    for (const handler of this.handlers) handler(message);
  }

  private ensureProcess(): void {
    if (this.disposed) return;
    if (this.child !== null && this.child.exitCode === null) return;

    const child = spawn(this.options.exePath, [...(this.options.args ?? [])], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    this.lineBuffer = '';

    child.stdin.on('error', (error: Error) => {
      /* 子进程刚退出时写入会 EPIPE：属于正常竞态，不能让它变成未捕获异常 */
      this.log(`[nova-native] stdin error: ${error.message}`);
    });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.feed(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      const line = chunk.trimEnd();
      if (line.length > 0) this.log(`[cicada-player] ${line}`);
    });
    child.on('error', (error: Error) => {
      this.log(`[nova-native] process error: ${error.message}`);
      this.emit({ name: 'error', message: error.message });
    });
    child.on('exit', (code: number | null) => {
      this.child = null;
      this.surfaceAttached = false;
      this.rejectPending();
      if (!this.disposed) {
        this.emit({
          name: 'error',
          message: `native player process exited (code ${String(code)})`,
        });
      }
    });
  }

  private send(payload: Record<string, unknown>): void {
    if (this.disposed) return;
    const stdin = this.child?.stdin;
    if (!stdin?.writable) return;
    stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private feed(chunk: string): void {
    this.lineBuffer += chunk;
    let index = this.lineBuffer.indexOf('\n');
    while (index >= 0) {
      const line = this.lineBuffer.slice(0, index);
      this.lineBuffer = this.lineBuffer.slice(index + 1);
      this.handleLine(line);
      index = this.lineBuffer.indexOf('\n');
    }
  }

  private handleLine(line: string): void {
    if (line.length === 0) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.log(`[nova-native] bad json line: ${line}`);
      return;
    }
    if (!isRecord(parsed)) return;

    const replyId = parsed['reply'];
    if (typeof replyId === 'number') {
      this.resolveReply(replyId, parsed);
      return;
    }

    const name = parsed['event'];
    if (typeof name === 'string' && name.length > 0) {
      this.dispatch(name, parsed);
    }
  }

  private resolveReply(id: number, payload: Record<string, unknown>): void {
    const numberQuery = this.numberQueries.get(id);
    if (numberQuery) {
      clearTimeout(numberQuery.timer);
      this.numberQueries.delete(id);
      numberQuery.resolve(toNumber(payload[numberQuery.field]));
      return;
    }
    const resolutionQuery = this.resolutionQueries.get(id);
    if (resolutionQuery) {
      clearTimeout(resolutionQuery.timer);
      this.resolutionQueries.delete(id);
      resolutionQuery.resolve([
        toNumber(payload['width']),
        toNumber(payload['height']),
      ]);
    }
  }

  private dispatch(name: string, payload: Record<string, unknown>): void {
    switch (name) {
      case 'prepared':
        void this.emitPrepared();
        break;
      case 'positionUpdate': {
        const timeMs = toNumber(payload['value']);
        this.lastPositionMs = timeMs;
        this.emit({ name: 'position', time: timeMs / 1000 });
        break;
      }
      case 'bufferedPositionUpdate':
        this.emit({ name: 'buffered', time: toNumber(payload['value']) / 1000 });
        break;
      case 'seeking':
        // 该事件只带 seekInCache 标志，不含位置：时间取本次 seek 的目标点
        this.emit({ name: 'seeking', time: this.lastPositionMs / 1000 });
        break;
      case 'seekEnd':
        this.emit({ name: 'seeked', time: this.lastPositionMs / 1000 });
        break;
      case 'firstFrameShow':
        this.emit({ name: 'playing', time: this.lastPositionMs / 1000 });
        break;
      case 'autoPlayStart':
        this.emit({ name: 'play', time: this.lastPositionMs / 1000 });
        break;
      case 'completion':
        this.emitEnded();
        break;
      case 'videoSizeChanged':
        this.emit({
          name: 'videoSize',
          width: toNumber(payload['first']),
          height: toNumber(payload['second']),
        });
        break;
      case 'mediaInfo': {
        const streams: NativeQualityStream[] = [];
        const rawStreams = payload['streams'];
        if (Array.isArray(rawStreams)) {
          for (const item of rawStreams) {
            if (!isRecord(item)) continue;
            const index = toNumber(item['index'], -1);
            if (!Number.isInteger(index) || index < 0) continue;
            streams.push({
              index,
              width: toNumber(item['width']),
              height: toNumber(item['height']),
              bandwidth: toNumber(item['bandwidth']),
              bitrate: toNumber(item['bitrate']),
              codec: typeof item['codec'] === 'string' ? item['codec'] : '',
            });
          }
        }
        this.emit({
          name: 'mediaInfo',
          streams,
          totalBitrate: toNumber(payload['totalBitrate']),
        });
        // 回调线程上报的索引可能还是 -1：主线程再查一次拿准确值
        void this.emitCurrentStream();
        break;
      }
      case 'currentStream':
        this.emit({ name: 'currentStream', index: toNumber(payload['index'], -1) });
        break;
      case 'streamSwitchSuc':
        this.emit({
          name: 'streamSwitch',
          index: toNumber(payload['index'], -1),
          width: toNumber(payload['width']),
          height: toNumber(payload['height']),
          bandwidth: toNumber(payload['bandwidth']),
          bitrate: toNumber(payload['bitrate']),
          codec: typeof payload['codec'] === 'string' ? payload['codec'] : '',
        });
        break;
      case 'stats':
        this.emit({
          name: 'stats',
          fps: toNumber(payload['fps']),
          downloadSpeed: toNumber(payload['downloadSpeed']),
        });
        break;
      case 'downloadSpeed':
        this.emit({ name: 'downloadSpeed', value: toNumber(payload['value']) });
        break;
      case 'loadingStart':
        this.emit({ name: 'waiting' });
        break;
      case 'loadingEnd':
        this.emit({ name: 'canplay' });
        break;
      case 'error':
        this.emit({
          name: 'error',
          code: toNumber(payload['code']),
          message: String(payload['msg'] ?? 'native playback error'),
        });
        break;
      case 'statusChanged':
        this.dispatchStatus(toNumber(payload['value']));
        break;
      case 'captureScreen': {
        const data = payload['data'];
        if (typeof data === 'string' && data.length > 0) {
          const buffer = Buffer.from(data, 'base64');
          for (const handler of this.captureHandlers) handler(buffer);
          // 同时以事件形式回推渲染层：截图 API 不再只服务于主进程钩子
          this.emit({ name: 'captureScreen', data });
        }
        break;
      }
      default:
        break;
    }
  }

  private emitEnded(): void {
    if (this.endedEmitted) return;
    this.endedEmitted = true;
    this.emit({ name: 'ended', time: this.lastPositionMs / 1000 });
  }

  private dispatchStatus(status: number): void {
    const time = this.lastPositionMs / 1000;
    switch (status) {
      case PlayerStatus.PLAYING:
        this.endedEmitted = false;
        this.emit({ name: 'play', time });
        this.emit({ name: 'playing', time });
        break;
      case PlayerStatus.PAUSED:
        this.emit({ name: 'pause', time });
        break;
      case PlayerStatus.COMPLETION:
        this.emitEnded();
        break;
      case PlayerStatus.ERROR:
        this.emit({ name: 'error', message: 'native player reported error status' });
        break;
      default:
        break;
    }
  }

  private async emitPrepared(): Promise<void> {
    const durationMs = await this.queryNumber('duration', 'duration');
    const [width, height] = await this.queryResolution();
    this.emit({
      name: 'prepared',
      duration: durationMs / 1000,
      width,
      height,
    });
    void this.emitCurrentStream();
  }

  private async emitCurrentStream(): Promise<void> {
    const index = await this.queryStreamIndex();
    this.emit({ name: 'currentStream', index });
  }

  private queryStreamIndex(): Promise<number> {
    this.ensureProcess();
    if (this.child === null) return Promise.resolve(-1);
    const id = this.nextQueryId++;
    return new Promise<number>((resolve) => {
      const timer = setTimeout(() => {
        this.numberQueries.delete(id);
        resolve(-1);
      }, QUERY_TIMEOUT_MS);
      this.numberQueries.set(id, {
        field: 'index',
        resolve: (value) => resolve(value >= 0 ? value : -1),
        timer,
      });
      this.send({ cmd: 'currentStream', id });
    });
  }

  private queryNumber(cmd: string, field: string): Promise<number> {
    this.ensureProcess();
    if (this.child === null) return Promise.resolve(0);
    const id = this.nextQueryId++;
    return new Promise<number>((resolve) => {
      const timer = setTimeout(() => {
        this.numberQueries.delete(id);
        resolve(0);
      }, QUERY_TIMEOUT_MS);
      this.numberQueries.set(id, { field, resolve, timer });
      this.send({ cmd, id });
    });
  }

  private queryResolution(): Promise<[number, number]> {
    this.ensureProcess();
    if (this.child === null) return Promise.resolve([0, 0]);
    const id = this.nextQueryId++;
    return new Promise<[number, number]>((resolve) => {
      const timer = setTimeout(() => {
        this.resolutionQueries.delete(id);
        resolve([0, 0]);
      }, QUERY_TIMEOUT_MS);
      this.resolutionQueries.set(id, { resolve, timer });
      this.send({ cmd: 'videoResolution', id });
    });
  }

  private rejectPending(): void {
    for (const query of this.numberQueries.values()) {
      clearTimeout(query.timer);
      query.resolve(0);
    }
    this.numberQueries.clear();
    for (const query of this.resolutionQueries.values()) {
      clearTimeout(query.timer);
      query.resolve([0, 0]);
    }
    this.resolutionQueries.clear();
  }
}

export interface IpcMainLike {
  on(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): void;
  removeListener(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): void;
}

export interface NativePlayerIpcWindow extends NativeHostWindow {
  webContents: {
    send(channel: string, message: unknown): void;
    isDestroyed?(): boolean;
  };
}

export interface NativePlayerIpcOptions {
  ipcMain: IpcMainLike;
  /** 从 IPC 事件解析出宿主窗口；无法解析时返回 null（命令被丢弃） */
  getWindow(event: unknown): NativePlayerIpcWindow | null;
  exePath: string | (() => string);
  args?: readonly string[];
  decoder?: 'hardware' | 'software';
  /** 返回宿主窗口所在显示器的 scaleFactor（CSS 逻辑像素 → 物理像素换算） */
  getScaleFactor?: () => number;
  logger?: (line: string) => void;
  channels?: { command: string; event: string };
}

export interface NativePlayerIpcController {
  readonly host: NativePlayerHost | null;
  dispose(): void;
}

/**
 * 注册主进程 IPC：
 *
 *   registerNativePlayerIpc({ ipcMain, getWindow, exePath: '...CicadaPlayer.exe' });
 *
 * 命令只接受协议白名单，窗口句柄永远取自 IPC 发送方，不接受渲染层传入。
 */
export function registerNativePlayerIpc(
  options: NativePlayerIpcOptions,
): NativePlayerIpcController {
  const channels = options.channels ?? NATIVE_PLAYER_CHANNELS;
  let host: NativePlayerHost | null = null;
  let activeWindow: NativePlayerIpcWindow | null = null;

  const ensureHost = (win: NativePlayerIpcWindow): NativePlayerHost => {
    if (host === null) {
      const exePath =
        typeof options.exePath === 'function' ? options.exePath() : options.exePath;
      host = new NativePlayerHost({
        exePath,
        args: options.args,
        decoder: options.decoder,
        getScaleFactor: options.getScaleFactor,
        logger: options.logger,
      });
      host.onEvent((message) => {
        const target = activeWindow;
        if (!target || target.isDestroyed?.() || target.webContents.isDestroyed?.()) return;
        target.webContents.send(channels.event, message);
      });
    }
    activeWindow = win;
    host.attachWindow(win);
    return host;
  };

  const listener = (event: unknown, payload?: unknown): void => {
    const command = normalizeCommand(payload);
    if (!command) return;
    const win = options.getWindow(event);
    if (!win) return;

    if (command.type === 'detach') {
      host?.detachWindow();
      return;
    }

    const player = ensureHost(win);
    switch (command.type) {
      case 'attach':
      case 'resize':
        player.updateRenderWindow();
        break;
      case 'rect':
        // 分栏布局的视频区域贴合：内部已按 scaleFactor 换算并下发 exe
        player.setSurfaceRect(command.rect ?? null);
        break;
      case 'load':
        player.load(command.url, {
          startTime: command.startTime,
          autoplay: command.autoplay,
        });
        break;
      case 'loadManifest':
        player.loadManifest(command.manifest, {
          startTime: command.startTime,
          autoplay: command.autoplay,
        });
        break;
      case 'play':
        player.play();
        break;
      case 'pause':
        player.pause();
        break;
      case 'seek':
        player.seek(command.time);
        break;
      case 'volume':
        player.setVolume(command.volume);
        break;
      case 'muted':
        player.setMuted(command.muted);
        break;
      case 'rate':
        player.setPlaybackRate(command.rate);
        break;
      case 'loop':
        player.setLoop(command.loop);
        break;
      case 'quality':
        player.selectTrack(command.index);
        break;
      case 'scaleMode':
        player.setScaleMode(command.value);
        break;
      case 'mirrorMode':
        player.setMirrorMode(command.value);
        break;
      case 'rotateMode':
        player.setRotateMode(command.value);
        break;
      case 'decoder':
        player.setDecoderType(command.value);
        break;
      case 'option':
        player.setOption(command.key, command.value);
        break;
      case 'captureScreen':
        player.captureScreen();
        break;
      default:
        break;
    }
  };

  options.ipcMain.on(channels.command, listener);

  return {
    get host(): NativePlayerHost | null {
      return host;
    },
    dispose(): void {
      options.ipcMain.removeListener(channels.command, listener);
      host?.dispose();
      host = null;
      activeWindow = null;
    },
  };
}