import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  screen,
} from 'electron';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  registerNativePlayerIpc,
  type NativePlayerIpcController,
  type NativePlayerIpcWindow,
} from '@themelios/nova-native/main';

const DEV_EXE =
  'D:/hilihili/CicadaPlayerNext/platform/node/build/Release/NovaPlayer.exe';

function resolveExePath(): string {
  const fromEnv = process.env['NOVA_PLAYER_EXE'];
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  if (app.isPackaged) {
    return join(process.resourcesPath, 'NovaPlayer', 'NovaPlayer.exe');
  }
  return DEV_EXE;
}

let mainWindow: BrowserWindow | null = null;
let controller: NativePlayerIpcController | null = null;

const SHELL_SET_FULLSCREEN = 'nova-shell:set-fullscreen';
const SHELL_FULLSCREEN_STATE = 'nova-shell:fullscreen-state';
const SHELL_PICK_VIDEOS = 'nova-shell:pick-videos';
const SHELL_PICK_JSON = 'nova-shell:pick-json';

/**
 * 文件选择器目录记忆
 *
 * Electron 的 open dialog 默认每次都从系统默认位置打开，不会跨次记住上次
 * 浏览目录。这里按用途（本地视频 / JSON 清单）各记一个最近目录落盘到
 * userData，下次打开直接定位；目录失效（被删/改名）时自动忽略。
 */
type PickerKind = 'video' | 'json';

interface PickerDirStore {
  video?: string;
  json?: string;
}

const PICKER_DIR_FILE = 'file-dialog.json';

let pickerDirs: PickerDirStore = {};

function pickerDirStorePath(): string {
  return join(app.getPath('userData'), PICKER_DIR_FILE);
}

/** 读取已记忆的目录（不存在 / 损坏都按空处理） */
function loadPickerDirs(): void {
  try {
    const raw = readFileSync(pickerDirStorePath(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      pickerDirs = {
        video: typeof record.video === 'string' ? record.video : undefined,
        json: typeof record.json === 'string' ? record.json : undefined,
      };
    }
  } catch {
    /* 首次运行 / 文件损坏：保持空记忆 */
  }
}

/** 记住本次选择所在目录（同目录不重复落盘） */
function rememberPickerDir(kind: PickerKind, filePath: string): void {
  const dir = dirname(filePath);
  if (!dir || pickerDirs[kind] === dir) return;
  pickerDirs = { ...pickerDirs, [kind]: dir };
  try {
    mkdirSync(dirname(pickerDirStorePath()), { recursive: true });
    writeFileSync(pickerDirStorePath(), JSON.stringify(pickerDirs, null, 2), 'utf8');
  } catch (error) {
    console.warn('[nova-native] persist picker dir failed', error);
  }
}

/** 默认打开目录：记忆目录仍存在才用，否则交回系统默认 */
function pickerDefaultPath(kind: PickerKind): string | undefined {
  const dir = pickerDirs[kind];
  return dir && existsSync(dir) ? dir : undefined;
}

/** 本地视频选择：返回 [{ path, url, name }]，取消时为空数组 */
function registerPickerIpc(): void {
  loadPickerDirs();

  ipcMain.handle(SHELL_PICK_VIDEOS, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return [];
    const result = await dialog.showOpenDialog(win, {
      title: '选择本地视频',
      buttonLabel: '添加到播放列表',
      // 记忆上次浏览目录：同一个应用再次打开时直接回到上次位置
      defaultPath: pickerDefaultPath('video'),
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '视频文件',
          extensions: ['mp4', 'mkv', 'webm', 'mov', 'm4v', 'flv', 'avi', 'ts', 'm3u8'],
        },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    const first = result.filePaths[0];
    if (typeof first === 'string' && first.length > 0) {
      rememberPickerDir('video', first);
    }
    return result.filePaths.map((filePath) => ({
      path: filePath,
      url: pathToFileURL(filePath).href,
      name: basename(filePath),
    }));
  });

  /*
   * JSON 清单选择：走主进程 open dialog（挂在同一个应用窗口上 + 记住目录），
   * 不再用渲染进程的 <input type="file">——后者在无边框透明窗口里会另起
   * 一个独立窗口且不记忆浏览位置。
   */
  ipcMain.handle(SHELL_PICK_JSON, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: '选择 MediaManifest JSON 清单',
      buttonLabel: '使用该清单',
      defaultPath: pickerDefaultPath('json'),
      properties: ['openFile'],
      filters: [
        { name: 'JSON 清单', extensions: ['json'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    };
    const result =
      win && !win.isDestroyed()
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    if (typeof filePath !== 'string' || filePath.length === 0) return null;
    rememberPickerDir('json', filePath);
    try {
      const text = readFileSync(filePath, 'utf8');
      return { path: filePath, name: basename(filePath), text };
    } catch (error) {
      throw new Error(
        `读取 JSON 文件失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });
}

/** 窗口级全屏：原生画面是窗口子窗口，不能用浏览器元素全屏 */
function setupShellIpc(win: BrowserWindow): void {
  const notify = (active: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send(SHELL_FULLSCREEN_STATE, active);
  };
  win.on('enter-full-screen', () => notify(true));
  win.on('leave-full-screen', () => notify(false));
  const onSetFullscreen = (event: Electron.IpcMainEvent, flag: unknown): void => {
    if (event.sender !== win.webContents || win.isDestroyed()) return;
    win.setFullScreen(flag === true);
  };
  ipcMain.on(SHELL_SET_FULLSCREEN, onSetFullscreen);
  win.on('closed', () => ipcMain.removeListener(SHELL_SET_FULLSCREEN, onSetFullscreen));

  // 渲染进程崩溃会留下未绘制的透明窗口（桌面直接透出）——直接重新加载页面
  win.webContents.on('render-process-gone', () => {
    if (!win.isDestroyed()) win.webContents.reload();
  });
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    // 系统原生最小化/最大化/关闭（WCO 覆盖层），不再自绘按钮：
    // 渲染进程卡死时这三个按钮仍由系统绘制/响应，窗口关得掉
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#141418',
      symbolColor: '#c9c9d1',
      height: 34,
    },
    transparent: true,
    backgroundColor: '#00000000',
    useContentSize: true,
    title: 'Nova Player - CicadaPlayer',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      // 保留开发者工具用于调试，不要关闭
      devTools: true,
    },
  });

  // 透明打洞窗口没有可见菜单栏，显式提供 F12 / Ctrl+Shift+I 调试快捷键
  win.webContents.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase();
    const isDevToolsShortcut =
      input.type === 'keyDown' &&
      (input.key === 'F12' || (input.control && input.shift && key === 'i'));
    if (!isDevToolsShortcut) return;
    win.webContents.toggleDevTools();
    event.preventDefault();
  });

  win.on('ready-to-show', () => win.show());

  win.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[renderer] ${message}`);
  });

  const webMode = process.env['NOVA_NATIVE_WEB'] === '1';
  if (process.env['ELECTRON_RENDERER_URL']) {
    const url = process.env['ELECTRON_RENDERER_URL'];
    void win.loadURL(webMode ? `${url}?web=1` : url);
  } else {
    void win.loadFile(
      join(__dirname, '../renderer/index.html'),
      webMode ? { query: { web: '1' } } : undefined,
    );
  }

  return win;
}

const PROBE_VIDEO_URL =
  'file:///D:/hilihili/CicadaPlayerNext/platform/node/test.mp4';

/**
 * 探针共用：应用默认空态启动，探针需要在开始前显式加载测试视频
 * （正式使用由用户在「打开本地文件」里选片触发，走同一套 setConfig 路径）
 */
async function primeProbeVideo(win: BrowserWindow): Promise<void> {
  await win.webContents.executeJavaScript(`(() => {
    const p = window.__novaPlayer;
    if (!p) return;
    p.setConfig({
      playlist: [
        { id: 'probe', src: ${JSON.stringify(PROBE_VIDEO_URL)}, title: 'probe' },
      ],
      playlistIndex: 0,
    });
  })()`);
}

function startSmokeTest(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });
  const started = Date.now();
  const mode = process.env['NOVA_NATIVE_WEB'] === '1' ? 'web' : 'native';
  let round = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const snapshot = async (): Promise<void> => {
    round += 1;
    try {
      const data = await win.webContents.executeJavaScript(
        `(() => {
          const player = window.__novaPlayer;
          if (!player) return { error: 'player not mounted' };
          const wrap = document.querySelector('.nova-player-video-wrap');
          const rect = wrap ? wrap.getBoundingClientRect() : null;
          const subtitle = document.querySelector('.subtitle-text');
          const dmApi = player.getPluginAPI('danmaku');
          const dmStats = dmApi && dmApi.getStats ? dmApi.getStats() : null;
          const subApi = player.getPluginAPI('subtitle');
          const subStatus = subApi && subApi.getStatus ? subApi.getStatus() : null;
          return {
            mode: '${mode}',
            at: ${Date.now()} - ${started},
            state: player.getState().state,
            time: player.getCurrentTime(),
            duration: player.getDuration(),
            native: document.querySelector('.nova-player-container')
              ?.classList.contains('state-native-media') ?? false,
            danmaku: document.querySelectorAll(
              '.danmaku-layer .danmaku-x-roll, .danmaku-layer .danmaku-x-center'
            ).length,
            dmPlaying: dmStats ? dmStats.isPlaying : null,
            subtitle: subtitle ? subtitle.textContent : '',
            subItems: subStatus ? subStatus.itemCount : null,
            rect: rect
              ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
              : null
          };
        })()`,
      );
      const line = `[smoke] ${JSON.stringify(data)}`;
      console.log(line);
      writeFileSync(
        join(artifactDir, `snapshot-${mode}-${round}.json`),
        JSON.stringify(data, null, 2),
      );
    } catch (error) {
      console.error('[smoke] snapshot failed', error);
    }

    if (round === 3) {
      try {
        const image = await win.webContents.capturePage();
        writeFileSync(join(artifactDir, `chromium-overlay-${mode}.png`), image.toPNG());
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: 1920, height: 1080 },
        });
        const screen = sources[0];
        if (screen) {
          writeFileSync(join(artifactDir, `desktop-screen-${mode}.png`), screen.thumbnail.toPNG());
          console.log('[smoke] desktop screenshot saved');
        }
      } catch (error) {
        console.error('[smoke] capture failed', error);
      }
    }
    if (round >= 9) {
      console.log('[smoke] done, quitting');
      if (timer) clearInterval(timer);
      controller?.dispose();
      controller = null;
      win.destroy();
      app.exit(0);
    }
  };

  setTimeout(() => {
    void primeProbeVideo(win);
    void snapshot();
    timer = setInterval(() => void snapshot(), 1500);
    const stop = setTimeout(() => {
      if (timer) clearInterval(timer);
    }, 20000);
    win.on('closed', () => {
      if (timer) clearInterval(timer);
      clearTimeout(stop);
    });
  }, 4000);
}

function startInteractionTest(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });

  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

  const snapshotScript = `(() => {
    window.__diagErrors = window.__diagErrors || [];
    if (!window.__diagErrBound) {
      window.__diagErrBound = true;
      window.addEventListener('error', (e) => window.__diagErrors.push({ type: 'error', message: String(e.message), stack: e.error && e.error.stack }));
      window.addEventListener('unhandledrejection', (e) => window.__diagErrors.push({ type: 'rejection', message: String(e.reason && (e.reason.stack || e.reason.message || e.reason)) }));
    }
    const p = window.__novaPlayer;
    if (!p) return { tag: window.__tag, error: 'no player' };
    const r = (el) => el ? { x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null;
    const cont = document.querySelector('.nova-player-container');
    const side = document.getElementById('side-panel');
    const fallback = document.getElementById('native-fallback');
    return {
      tag: window.__tag,
      state: p.getState().state,
      time: p.getCurrentTime(),
      duration: p.getDuration(),
      videoPaused: p.videoEl ? p.videoEl.paused : null,
      fullscreenEl: document.fullscreenElement ? document.fullscreenElement.className : null,
      bodyFullscreen: document.body.classList.contains('is-fullscreen'),
      sideVisible: side ? getComputedStyle(side).display !== 'none' : null,
      fallbackHidden: fallback ? fallback.hidden : null,
      fallbackText: fallback && !fallback.hidden ? fallback.textContent : '',
      hostRect: r(document.getElementById('player')),
      contRect: r(cont),
      wrapRect: r(document.querySelector('.nova-player-video-wrap')),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      contBg: cont ? getComputedStyle(cont).backgroundColor : null,
      errors: window.__diagErrors.slice(-6),
    };
  })()`;

  const snap = async (tag: string): Promise<unknown> => {
    await win.webContents.executeJavaScript(
      `window.__tag = ${JSON.stringify(tag)}`,
    );
    const data = await win.webContents.executeJavaScript(snapshotScript);
    console.log(`[interact] ${tag}`, JSON.stringify(data));
    return data;
  };
  const clickPlay = (): Promise<unknown> =>
    win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-play')?.click()`,
    );
  const clickFull = (): Promise<unknown> =>
    win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-full')?.click()`,
    );

  const run = async (): Promise<void> => {
    const steps: unknown[] = [];
    await primeProbeVideo(win);
    await sleep(1200);
    steps.push(await snap('baseline'));
    steps.push(await snap('baseline+700ms'));

    // 普通窗口截图：确认系统原生窗口按钮（WCO）与透明打洞都正常
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });
      if (sources[0]) {
        writeFileSync(join(artifactDir, 'interact-window.png'), sources[0].thumbnail.toPNG());
      }
    } catch (error) {
      console.error('[interact] window capture failed', error);
    }

    await clickPlay();
    await sleep(800);
    steps.push(await snap('paused'));
    await sleep(700);
    steps.push(await snap('paused+700ms'));

    await clickPlay();
    await sleep(900);
    steps.push(await snap('resumed'));

    // 进度条点击 seek：点在 20% 处（与自然播放进度错开），验证命令真的下发到原生进程
    const seekClicked = await win.webContents.executeJavaScript(`(() => {
      const area = document.querySelector('.nova-player-progress-area');
      if (!area) return false;
      const rect = area.getBoundingClientRect();
      area.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.2,
        clientY: rect.top + Math.min(6, rect.height / 2),
      }));
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return true;
    })()`);
    console.log('[interact] progress seek dispatched', seekClicked);
    await sleep(1200);
    steps.push(await snap('seeked-20%'));

    await clickFull();
    await sleep(1800);
    steps.push(await snap('fullscreen'));
    // 透明/无边框窗口上 Electron 的 isFullScreen() 与窗口实际尺寸不一致，只做记录
    console.log('[interact] fullscreen bounds', JSON.stringify(win.getBounds()));
    try {
      const image = await win.webContents.capturePage();
      writeFileSync(join(artifactDir, 'interact-chromium.png'), image.toPNG());
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });
      if (sources[0]) {
        writeFileSync(join(artifactDir, 'interact-desktop.png'), sources[0].thumbnail.toPNG());
      }
    } catch (error) {
      console.error('[interact] capture failed', error);
    }

    await clickFull();
    await sleep(1500);
    steps.push(await snap('fullscreen-exit'));
    console.log('[interact] exit bounds', JSON.stringify(win.getBounds()));

    // 系统原生窗口按钮（WCO）：直接驱动 BrowserWindow 验证最大化/还原/最小化
    win.maximize();
    await sleep(1200);
    steps.push(await snap('maximized'));
    console.log(
      '[interact] maximize bounds',
      JSON.stringify(win.getBounds()),
      'isMaximized',
      win.isMaximized(),
    );
    win.unmaximize();
    await sleep(1000);
    console.log(
      '[interact] restore bounds',
      JSON.stringify(win.getBounds()),
      'isMaximized',
      win.isMaximized(),
    );
    win.minimize();
    await sleep(800);
    console.log('[interact] minimized', win.isMinimized());
    win.restore();
    await sleep(800);
    steps.push(await snap('restored-window'));

    writeFileSync(join(artifactDir, 'interact-steps.json'), JSON.stringify(steps, null, 2));

    controller?.dispose();
    controller = null;
    win.destroy();
    app.exit(0);
  };

  win.webContents.once('did-finish-load', () => {
    setTimeout(() => void run(), 5000);
  });
}

function startResizeProbe(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const snap = async (tag: string): Promise<unknown> => {
    const data = await win.webContents.executeJavaScript(`(() => {
      const p = window.__novaPlayer;
      if (!p) return { tag: '${tag}', error: 'no player' };
      const fallback = document.getElementById('native-fallback');
      return {
        tag: '${tag}',
        state: p.getState().state,
        time: p.getCurrentTime(),
        fallbackHidden: fallback ? fallback.hidden : null,
        fallbackText: fallback && !fallback.hidden ? fallback.textContent : '',
      };
    })()`);
    console.log(`[probe] ${tag}`, JSON.stringify(data), 'bounds', JSON.stringify(win.getBounds()));
    return data;
  };

  const run = async (): Promise<void> => {
    await sleep(1200);
    await primeProbeVideo(win);
    await sleep(1200);
    if (process.env['NOVA_NATIVE_PROBE'] === 'paused-resize') {
      await win.webContents.executeJavaScript(
        `document.querySelector('.nova-player-ctrl-play')?.click()`,
      );
      await sleep(800);
      await snap('paused');
    }
    await snap('before-resize');
    win.setSize(1600, 900);
    await sleep(1500);
    await snap('after-resize-1600x900');
    await sleep(800);
    await snap('after-resize-hold');
    try {
      // 桌面截图（capturePage 拍不到原生子窗口）：确认暂停缩放后画面没有变黑
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });
      if (sources[0]) {
        writeFileSync(join(artifactDir, 'resize-paused-desktop.png'), sources[0].thumbnail.toPNG());
      }
    } catch (error) {
      console.error('[probe] capture failed', error);
    }
    win.setSize(1280, 720);
    await sleep(1500);
    await snap('after-resize-back');
    writeFileSync(
      join(artifactDir, 'resize-probe.json'),
      JSON.stringify({ done: true }, null, 2),
    );
    controller?.dispose();
    controller = null;
    win.destroy();
    app.exit(0);
  };

  win.webContents.once('did-finish-load', () => {
    setTimeout(() => void run(), 5000);
  });
}

function startPlaylistProbe(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

  const VIDEO_A =
    'file:///D:/hilihili/CicadaPlayerNext/platform/node/test.mp4';
  const VIDEO_B =
    'file:///D:/hilihili/front/hili-front/apps/member/public/editor-module-verify.mp4';

  const snapshot = async (tag: string): Promise<unknown> => {
    const data = await win.webContents.executeJavaScript(`(() => {
      const p = window.__novaPlayer;
      const list = p ? p.getPlaylist() : [];
      const items = [...document.querySelectorAll('#playlist .playlist-item')];
      const bar = document.querySelector('.nova-player-sending-bar');
      const center = document.querySelector('.nova-player-control-bottom-center');
      const side = document.getElementById('side-panel');
      const fallback = document.getElementById('native-fallback');
      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      return {
        tag: '${tag}',
        playlistLength: list.length,
        src: list[0]?.src ?? '',
        index: p ? p.getCurrentIndex() : null,
        prev: Boolean(document.querySelector('.nova-player-ctrl-prev')),
        next: Boolean(document.querySelector('.nova-player-ctrl-next')),
        episodesButton: (() => {
          const el = document.querySelector('.nova-player-ctrl-eplist');
          if (!el) return 'absent';
          const cs = getComputedStyle(el);
          return {
            visibility: cs.visibility,
            width: cs.width,
            hasPlaylist: el.classList.contains('nova-player-has-playlist'),
            stateShow: el.classList.contains('state-show'),
          };
        })(),
        episodesMenu: (() => {
          const menu = document.querySelector(
            '.nova-player-ctrl-eplist-menu-wrap'
          );
          const items = [
            ...document.querySelectorAll(
              '.nova-player-ctrl-eplist-multi-menu-item'
            ),
          ].map((el) => el.textContent ?? '');
          return menu
            ? {
                visibility: getComputedStyle(menu).visibility,
                opacity: getComputedStyle(menu).opacity,
                items,
              }
            : null;
        })(),
        addDialogOpen:
          document.getElementById('add-media-dialog')?.open ?? null,
        panelItems: items.length,
        activeItem: items.findIndex((el) => el.classList.contains('is-active')),
        activeText: items.find((el) => el.classList.contains('is-active'))?.textContent ?? '',
        count: document.getElementById('playlist-count')?.textContent ?? '',
        episodesPanelHidden:
          document.querySelector('.panel-playlist')?.hidden ?? null,
        fallbackHidden: fallback ? fallback.hidden : null,
        fallbackText:
          fallback && !fallback.hidden ? fallback.textContent : '',
        sendBarParent: bar?.parentElement?.className ?? '',
        sendBarClass: bar?.className ?? '',
        sendBarDisplay: bar ? getComputedStyle(bar).display : '',
        sendBarRect: rect(bar),
        pipDisplay: (() => {
          const el = document.querySelector('.nova-player-ctrl-pip');
          return el ? getComputedStyle(el).display : 'absent';
        })(),
        wideDisplay: (() => {
          const el = document.querySelector('.nova-player-ctrl-wide');
          return el ? getComputedStyle(el).display : 'absent';
        })(),
        centerRect: rect(center),
        containerClass:
          document.querySelector('.nova-player-container')?.className ?? '',
        bodyClass: document.body.className,
        sideVisible: side ? getComputedStyle(side).display !== 'none' : null,
        boxShadowDisabled: document
          .querySelector('.nova-player-container')
          ?.classList.contains('state-disable-box-shadow') ?? false,
      };
    })()`);
    console.log(`[playlist] ${tag}`, JSON.stringify(data));
    return data;
  };

  const captureDesktop = async (name: string): Promise<void> => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });
      if (sources[0]) {
        writeFileSync(join(artifactDir, name), sources[0].thumbnail.toPNG());
      }
    } catch (error) {
      console.error('[playlist] capture failed', error);
    }
  };

  /** 采样视频区中心的桌面像素（判断换片瞬间是否残留上一支视频的画面） */
  const sampleVideoPixel = async (): Promise<
    Record<string, number | string>
  > => {
    const geo = (await win.webContents.executeJavaScript(`(() => {
      const el = document.querySelector('.nova-player-video-area');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width * 0.25, y: r.y + r.height * 0.5 };
    })()`)) as { x: number; y: number } | null;
    if (!geo) return { error: 'no video area' };
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1920, height: 1080 },
    });
    const image = sources[0]?.thumbnail;
    if (!image) return { error: 'no screen source' };
    const bitmap = image.getBitmap();
    const size = image.getSize();
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const scaleX = size.width / display.bounds.width;
    const scaleY = size.height / display.bounds.height;
    const px = Math.round((bounds.x + geo.x) * scaleX);
    const py = Math.round((bounds.y + geo.y) * scaleY);
    const index = (py * size.width + px) * 4; // BGRA
    return {
      px,
      py,
      b: bitmap[index],
      g: bitmap[index + 1],
      r: bitmap[index + 2],
      a: bitmap[index + 3],
    };
  };

  const run = async (): Promise<void> => {
    await sleep(3000);
    const results: unknown[] = [await snapshot('initial-empty')];

    // 选集 tab 必须能真正显示列表面板（此前只按 .panel-empty 取面板会永远藏住）
    await win.webContents.executeJavaScript(
      `document.querySelector('.panel-tab[data-tab="episodes"]')?.click()`,
    );
    await sleep(300);
    results.push(await snapshot('episodes-tab-empty'));

    await win.webContents.executeJavaScript(`(() => {
      const p = window.__novaPlayer;
      p.setConfig({
        playlist: [
          { id: 'p1', src: ${JSON.stringify(VIDEO_A)}, title: '第一集' },
          { id: 'p2', src: ${JSON.stringify(VIDEO_B)}, title: '第二集' },
        ],
        playlistIndex: 0,
      });
    })()`);
    await sleep(2500);
    results.push(await snapshot('configured'));
    await captureDesktop('playlist-normal.png');

    await win.webContents.executeJavaScript(
      `document.querySelectorAll('#playlist .playlist-item')[1]?.click()`,
    );
    await sleep(2500);
    results.push(await snapshot('after-list-click-2'));
    await captureDesktop('playlist-switched.png');

    // 控制栏选集按钮：普通窗口也应可见，hover 后展开并列出全部条目
    await win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-eplist')?.dispatchEvent(
        new MouseEvent('mouseenter', { bubbles: true })
      )`,
    );
    await sleep(400);
    results.push(await snapshot('episodes-hover'));
    await win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-eplist')?.dispatchEvent(
        new MouseEvent('mouseleave', { bubbles: true })
      )`,
    );
    await sleep(300);

    // 添加视频 · URL：标题栏弹窗 -> 追加到列表并切到新条目
    await win.webContents.executeJavaScript(`(() => {
      document.getElementById('add-media-open')?.click();
      const url = document.getElementById('add-media-url');
      const title = document.getElementById('add-media-title');
      if (url) url.value = ${JSON.stringify(VIDEO_A)};
      if (title) title.value = 'URL 添加';
      document.getElementById('add-media-form')?.requestSubmit();
    })()`);
    await sleep(2500);
    results.push(await snapshot('after-url-add'));

    // 添加视频 · JSON：对象模式清单（分片列表指向本地文件，验证 loadManifest 通道）
    const manifestJson = JSON.stringify({
      duration: 6,
      mediaSourceType: 'dash',
      video: [
        {
          id: 'v0',
          baseUrl: VIDEO_A,
          bandwidth: 1200000,
          codecs: 'avc1.42E01E',
          width: 1280,
          height: 720,
          segmentInfo: {
            mode: 'list',
            segments: [{ duration: 6, url: VIDEO_A }],
          },
        },
      ],
      audio: [
        {
          id: 'a0',
          baseUrl: VIDEO_A,
          bandwidth: 128000,
          codecs: 'mp4a.40.2',
          segmentInfo: {
            mode: 'list',
            segments: [{ duration: 6, url: VIDEO_A }],
          },
        },
      ],
    });
    await win.webContents.executeJavaScript(`(() => {
      document.getElementById('add-media-open')?.click();
      document.querySelector('.add-media-mode[data-mode="json"]')?.click();
      const json = document.getElementById('add-media-json');
      const title = document.getElementById('add-media-title');
      if (json) json.value = ${JSON.stringify(manifestJson)};
      if (title) title.value = 'JSON 清单';
      document.getElementById('add-media-form')?.requestSubmit();
    })()`);
    await sleep(3000);
    results.push(await snapshot('after-json-add'));

    await win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-web')?.click()`,
    );
    await sleep(1500);
    results.push(await snapshot('web-fullscreen'));
    await captureDesktop('playlist-webscreen.png');

    await win.webContents.executeJavaScript(
      `document.querySelector('.nova-player-ctrl-web')?.click()`,
    );
    await sleep(1000);
    results.push(await snapshot('web-fullscreen-exit'));

    /*
     * 换片残帧验证：暂停在当前画面，切到一个无法解封装的文件。
     * 新视频首帧永远不会上屏，若换片时没有主动擦黑，画面会停留在
     * 上一支视频；擦黑后视频区应为纯黑（兜底层先隐藏，露出原生子窗口）。
     */
    const badFile = join(artifactDir, 'probe-bad.mp4');
    writeFileSync(badFile, '');
    await win.webContents.executeJavaScript(`(() => {
      const p = window.__novaPlayer;
      p.setConfig({ playback: { autoplay: false } });
      p.pause();
      p.setConfig({
        playlist: [
          { id: 'a', src: ${JSON.stringify(VIDEO_A)}, title: 'A' },
          { id: 'bad', src: ${JSON.stringify(pathToFileURL(badFile).href)}, title: 'BAD' },
        ],
        playlistIndex: 1,
      });
    })()`);
    await sleep(1500);
    await win.webContents.executeJavaScript(
      `(() => { const f = document.getElementById('native-fallback'); if (f) f.hidden = true; })()`,
    );
    await sleep(200);
    results.push({ tag: 'bad-switch-pixel', ...(await sampleVideoPixel()) });
    await captureDesktop('playlist-bad-switch.png');

    writeFileSync(
      join(artifactDir, 'playlist-probe.json'),
      JSON.stringify(results, null, 2),
    );
    controller?.dispose();
    controller = null;
    win.destroy();
    app.exit(0);
  };

  win.webContents.once('did-finish-load', () => {
    setTimeout(() => void run(), 3000);
  });
}

/**
 * 稳定性压测：反复缩放 / 暂停 / seek / 最大化 / 全屏，
 * 每一轮读取播放器状态、时间推进、错误与兜底层，验证原生进程不崩、不卡死
 */
function startStressProbe(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

  const read = async (tag: string): Promise<unknown> => {
    const data = await win.webContents.executeJavaScript(`(() => {
      window.__stressErrors = window.__stressErrors || [];
      if (!window.__stressBound) {
        window.__stressBound = true;
        window.addEventListener('error', (e) => window.__stressErrors.push(String(e.message)));
        window.addEventListener('unhandledrejection', (e) => window.__stressErrors.push(String(e.reason)));
      }
      const p = window.__novaPlayer;
      const fallback = document.getElementById('native-fallback');
      return {
        tag: '${tag}',
        time: p ? Number(p.getCurrentTime().toFixed(2)) : null,
        state: p ? p.getState().state : null,
        status: document.getElementById('status')?.textContent ?? '',
        fallbackHidden: fallback ? fallback.hidden : null,
        dataScreen: document.querySelector('.nova-player-container')?.getAttribute('data-screen'),
        errors: window.__stressErrors.slice(-4),
      };
    })()`);
    console.log(`[stress] ${tag}`, JSON.stringify(data), 'bounds', JSON.stringify(win.getBounds()));
    return data;
  };

  const run = async (): Promise<void> => {
    await sleep(4500);
    await primeProbeVideo(win);
    await sleep(1500);
    const rounds: unknown[] = [];
    const sizes = [
      [1100, 640],
      [1400, 820],
      [1000, 600],
    ];
    for (let i = 0; i < 8; i += 1) {
      const [w, h] = sizes[i % sizes.length];
      win.setSize(w, h);
      await sleep(450);
      await win.webContents.executeJavaScript(
        `document.querySelector('.nova-player-ctrl-play')?.click()`,
      );
      await sleep(250);
      await win.webContents.executeJavaScript(`(() => {
        const area = document.querySelector('.nova-player-progress-area');
        if (!area) return;
        const rect = area.getBoundingClientRect();
        area.dispatchEvent(new MouseEvent('mousedown', {
          bubbles: true,
          clientX: rect.left + rect.width * ${(0.2 + i * 0.08).toFixed(2)},
          clientY: rect.top + 4,
        }));
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      })()`);
      await sleep(450);
      if (i % 3 === 0) {
        win.maximize();
        await sleep(600);
        win.unmaximize();
        await sleep(400);
      }
      if (i % 4 === 1) {
        await win.webContents.executeJavaScript(
          `document.querySelector('.nova-player-ctrl-full')?.click()`,
        );
        await sleep(900);
        await win.webContents.executeJavaScript(
          `document.querySelector('.nova-player-ctrl-full')?.click()`,
        );
        await sleep(600);
      }
      rounds.push(await read(`round-${i}`));
    }

    // 结束前确认播放时间仍在推进（没有卡死）
    await win.webContents.executeJavaScript(
      `if (window.__novaPlayer && window.__novaPlayer.getState().state !== 'playing') window.__novaPlayer.play()`,
    );
    await sleep(400);
    const before = (await read('final-before')) as { time: number | null };
    await sleep(1200);
    const after = (await read('final-after')) as { time: number | null };
    const advancing =
      before.time !== null && after.time !== null ? after.time !== before.time : false;
    console.log('[stress] advancing', advancing);

    writeFileSync(
      join(artifactDir, 'stress-probe.json'),
      JSON.stringify({ advancing, rounds, before, after }, null, 2),
    );
    controller?.dispose();
    controller = null;
    win.destroy();
    app.exit(advancing ? 0 : 2);
  };

  win.webContents.once('did-finish-load', () => {
    setTimeout(() => void run(), 2000);
  });
}

function startSeekProbe(win: BrowserWindow): void {
  const artifactDir = join(__dirname, '../../artifacts');
  mkdirSync(artifactDir, { recursive: true });
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

  const run = async (): Promise<void> => {
    await sleep(4000);
    await primeProbeVideo(win);
    await sleep(1500);
    await win.webContents.executeJavaScript(`(() => { const p = window.__novaPlayer; p.pause(); })()`);
    await win.webContents.executeJavaScript(`(() => {
      const p = window.__novaPlayer;
      window.__seekProbe = { times: [], samples: [] };
      p.on('timeupdate', (payload) => {
        window.__seekProbe.times.push(Number((payload?.time ?? -1).toFixed(3)));
      });
      window.__sampler = setInterval(() => {
        window.__seekProbe.samples.push(Number(p.getCurrentTime().toFixed(3)));
      }, 100);
    })()`);
    await sleep(500);

    const phase = async (label: string, script: string): Promise<void> => {
      await win.webContents.executeJavaScript(script);
      await sleep(2000);
      const data = await win.webContents.executeJavaScript(
        `({ times: window.__seekProbe.times.splice(0), samples: window.__seekProbe.samples.splice(0) })`,
      );
      console.log(`[seekprobe] ${label}`, JSON.stringify(data));
    };

    await phase('paused-seek-3s', `(() => { const p = window.__novaPlayer; p.pause(); p.seek(3); })()`);
    await phase('playing-seek-5s', `(() => { const p = window.__novaPlayer; p.play(); p.seek(5); })()`);

    await win.webContents.executeJavaScript(`clearInterval(window.__sampler)`);
    controller?.dispose();
    controller = null;
    win.destroy();
    app.exit(0);
  };

  win.webContents.once('did-finish-load', () => {
    setTimeout(() => void run(), 2000);
  });
}

app.whenReady().then(() => {
  registerPickerIpc();
  mainWindow = createWindow();
  setupShellIpc(mainWindow);

  /*
   * 跨进程打洞渲染依赖 Win32 SetParent，exe 本身也只在 Windows 构建。
   * 其它平台不注册 IPC：渲染层拿不到 window.themeliosNative，自动回落 Web 后端。
   */
  if (process.platform === 'win32') {
    controller = registerNativePlayerIpc({
      ipcMain,
      getWindow: (event) => {
        const sender = (event as { sender?: Electron.WebContents }).sender;
        const win = sender ? BrowserWindow.fromWebContents(sender) : null;
        return win as unknown as NativePlayerIpcWindow | null;
      },
      exePath: resolveExePath,
      // 分栏布局区域贴合需要逻辑像素 → 物理像素换算
      getScaleFactor: () => {
        const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
        if (!win) return 1;
        return screen.getDisplayMatching(win.getBounds()).scaleFactor || 1;
      },
      logger: (line) => console.log(line),
    });
  }

  if (process.env['NOVA_NATIVE_TEST'] === '1') {
    startSmokeTest(mainWindow);
  } else if (process.env['NOVA_NATIVE_INTERACT'] === '1') {
    startInteractionTest(mainWindow);
  } else if (process.env['NOVA_NATIVE_PROBE']) {
    startResizeProbe(mainWindow);
  } else if (process.env['NOVA_NATIVE_PLAYLIST'] === '1') {
    startPlaylistProbe(mainWindow);
  } else if (process.env['NOVA_NATIVE_STRESS'] === '1') {
    startStressProbe(mainWindow);
  } else if (process.env['NOVA_NATIVE_SEEK'] === '1') {
    startSeekProbe(mainWindow);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow();
    }
  });
});

app.on('before-quit', () => {
  controller?.dispose();
  controller = null;
});

app.on('window-all-closed', () => {
  app.quit();
});