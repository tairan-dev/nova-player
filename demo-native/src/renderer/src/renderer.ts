import 'nova-video-player/style.css';
import './styles.css';
import {
  DanmakuType,
  VideoPlayer,
  bundledZhCN,
  type DanmakuItem,
  type PlayerConfig,
} from 'nova-video-player';
import { DanmakuPlugin } from '@themelios/plugins/danmaku';
import { SubtitlePlugin } from '@themelios/plugins/subtitle';
import type { SubtitlePluginAPI } from '@themelios/plugins/subtitle';
import {
  createNativeMediaBridge,
  getNativePlayerTransport,
} from '@themelios/nova-native';
import { setupApiPanel } from './api-panel';

declare global {
  interface Window {
    __novaPlayer?: VideoPlayer;
    novaShell?: {
      platform?: string;
      setFullscreen(flag: boolean): void;
      isFullscreen(): boolean;
      onChange(handler: (active: boolean) => void): () => void;
      pickVideos(): Promise<PickedVideo[]>;
      /** 选择 JSON 清单文件（取消返回 null；主进程读文件内容） */
      pickJson(): Promise<PickedJsonFile | null>;
    };
  }
}

/** preload `nova-shell:pick-videos` 的返回条目 */
interface PickedVideo {
  path: string;
  url: string;
  name: string;
}

/** preload `nova-shell:pick-json` 的返回条目 */
interface PickedJsonFile {
  path: string;
  name: string;
  text: string;
}

interface MediaEntry {
  src: string;
  title: string;
}

/** 追加到播放器列表并切到第一支新视频（不改动已有条目） */
function appendToPlaylist(player: VideoPlayer, entries: MediaEntry[]): void {
  if (entries.length === 0) return;
  const base = player.getPlaylist().map((item) => ({ ...item }));
  const start = base.length;
  const stamp = Date.now();
  player.setConfig({
    playlist: [
      ...base,
      ...entries.map((entry, index) => ({
        id: `media-${stamp}-${start + index}`,
        src: entry.src,
        title: entry.title,
      })),
    ],
    playlistIndex: start,
  });
}

function inferTitleFromUrl(url: string): string {
  try {
    const name = new URL(url).pathname.split('/').filter(Boolean).pop();
    if (name) return decodeURIComponent(name);
  } catch {
    /* 非标准 URL：直接显示原文 */
  }
  return url.length > 60 ? `${url.slice(0, 57)}…` : url;
}

const DEMO_SUBTITLE = `WEBVTT

00:00:00.500 --> 00:00:02.500
原生字幕：时间来自 MediaClock

00:00:02.800 --> 00:00:05.000
弹幕 / 字幕 / 控制栏全部复用

00:00:05.300 --> 00:00:07.800
CicadaPlayer.exe + D3D11 零拷贝`;

const DEMO_DANMAKU: DanmakuItem[] = [
  { id: 'n1', text: '原生子窗口打洞成功', time: 0.6, type: DanmakuType.SCROLL, color: '#ffffff' },
  { id: 'n2', text: 'Nova 控制栏覆盖在视频上方', time: 1.4, type: DanmakuType.SCROLL, color: '#7bdff2' },
  { id: 'n3', text: '弹幕只依赖 MediaClock', time: 2.2, type: DanmakuType.TOP, color: '#ffd166' },
  { id: 'n4', text: '拖窗口试试，画面不闪', time: 3.0, type: DanmakuType.SCROLL, color: '#ff9ecd' },
  { id: 'n5', text: 'CicadaPlayer D3D11 零拷贝', time: 3.8, type: DanmakuType.SCROLL, color: '#ffffff' },
  { id: 'n6', text: '字幕也走同一条时间轴', time: 4.6, type: DanmakuType.BOTTOM, color: '#9dffcb' },
  { id: 'n7', text: '纯 Web 后端随时可切回', time: 5.4, type: DanmakuType.SCROLL, color: '#ffffff' },
  { id: 'n8', text: '同一套 VideoPlayer 双后端', time: 6.2, type: DanmakuType.SCROLL, color: '#c7b8ff' },
  { id: 'n9', text: '循环播放中', time: 7.0, type: DanmakuType.TOP, color: '#ffb4a2' },
];

function setStatus(text: string, isError = false): void {
  const node = document.getElementById('status');
  if (!node) return;
  node.textContent = text;
  node.classList.toggle('is-error', isError);
}

/**
 * 原生画面兜底层
 *
 * 窗口是透明窗口（原生视频子窗口靠打洞露出），一旦原生画面未就绪或
 * 进程崩溃，视频区域下就是桌面。兜底层用不透明背景填住这块区域，
 * 首帧上屏后再移除。
 */
function setNativeFallback(message: string | null, isError = false): void {
  const node = document.getElementById('native-fallback');
  if (!node) return;
  if (message === null) {
    node.hidden = true;
    node.classList.remove('is-error');
    node.textContent = '';
    return;
  }
  node.hidden = false;
  node.classList.toggle('is-error', isError);
  node.textContent = message;
  if (isError) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'native-fallback-action';
    button.textContent = '刷新';
    button.addEventListener('click', () => location.reload());
    node.appendChild(button);
  }
}

/** 撤掉启动遮罩：等两帧，确认播放器首屏（含不透明兜底层）已经上屏 */
function removeBootMatte(): void {
  const matte = document.getElementById('boot-matte');
  if (!matte) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => matte.remove());
  });
}

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const forceWeb = params.get('web') === '1';
  // 默认空态：不预置任何视频，用户选择本地文件后才加载播放
  const videoUrl = params.get('src');

  const shell = window.novaShell;
  const transport = forceWeb ? null : getNativePlayerTransport();
  const bridge = transport ? createNativeMediaBridge(transport) : null;

  if (!forceWeb && !bridge) {
    if (shell?.platform && shell.platform !== 'win32') {
      setStatus(`当前平台（${shell.platform}）使用 Web 播放后端`);
    } else {
      setStatus('未找到原生桥接（window.themeliosNative），已降级为纯 Web', true);
    }
  }

  // 原生模式先盖住视频区域：原生子窗口首帧上屏前/崩溃后都不会透出桌面
  if (bridge) {
    setNativeFallback(
      videoUrl ? '正在加载原生画面…' : '选择本地文件开始播放…',
    );
  } else {
    setNativeFallback(null);
  }

  const config: PlayerConfig = {
    playerName: 'Nova Native',
    // 初始无播放源：由本地文件选择 / URL 参数决定第一支视频
    ...(videoUrl ? { src: videoUrl } : {}),
    native: bridge ?? undefined,
    // 原生画面是窗口子窗口：全屏必须映射为窗口全屏，浏览器元素全屏
    // 会重建合成器并让画面区域失配（CicadaPlayer 会跟着崩溃）
    fullscreenHost: shell
      ? {
          request: () => {
            shell.setFullscreen(true);
          },
          exit: () => {
            shell.setFullscreen(false);
          },
          isActive: () => shell.isFullscreen(),
          onChange: (handler) => shell.onChange(handler),
        }
      : undefined,
    playback: {
      // 空态下没有源自然不会起播；选片经 switchTo 加载时按此配置自动播放
      autoplay: true,
      muted: false,
      volume: 0.8,
      loop: true,
    },
    ui: {
      title: 'Nova × CicadaPlayer',
      // 弹幕发送栏常驻底部控制栏中央（与全屏形态一致）
      sendBarPosition: 'control',
      // 播放器外框阴影可配置关闭（透明打洞窗口里阴影会露出底色）
      disableBoxShadow: true,
      // 原生画面是宿主窗口子窗口：画中画与宽屏按钮都不适用。
      // 只在原生桥存在时关闭，纯 Web 后端（?web=1）保持默认配置
      ...(bridge
        ? { controls: { pip: false, wideScreen: false } }
        : {}),
    },
    // 播放器核心不内置语言包，中文文案由使用方注册（对齐 apps/web 播放页写法）
    i18n: {
      enabled: true,
      locale: 'zh-CN',
      fallbackLocale: 'zh-CN',
      messages: {
        'zh-CN': bundledZhCN,
      },
    },
    plugins: {
      list: [DanmakuPlugin(), SubtitlePlugin()],
    },
  };

  // 演示页每次启动使用干净的持久化状态，避免上次运行的播放偏好覆盖本次配置
  localStorage.clear();

  const player = new VideoPlayer(config);
  const host = document.getElementById('player');
  if (!host) throw new Error('#player not found');
  player.mount(host);
  window.__novaPlayer = player;
  setupPlaylist(player);
  setupAddMedia(player, Boolean(bridge));
  // API 操作面板：播放器公开 API + 原生桥专属能力的手动验证入口
  setupApiPanel(player, bridge);
  // 播放器已挂载且兜底层已就位，可以撤掉全窗口的启动遮罩
  removeBootMatte();

  // 画面区域贴合由播放器内部的 ResizeObserver（真实视频区域）上报，
  // 这里不再重复上报 host 尺寸，避免两条命令在窗口缩放时互相覆盖

  const updateStatus = (currentTime = player.getCurrentTime()): void => {
    const backend = bridge ? 'native' : 'web';
    setStatus(
      `${backend} · ${currentTime.toFixed(1)}s / ${player
        .getDuration()
        .toFixed(1)}s`,
    );
  };

  // 演示弹幕 / 字幕只在第一次真正加载视频后挂载（默认空态不铺演示数据）
  let demoContentLoaded = false;
  const loadDemoContent = (): void => {
    if (demoContentLoaded) return;
    demoContentLoaded = true;
    player.loadDanmaku(DEMO_DANMAKU);

    const subtitle = player.getPluginAPI<SubtitlePluginAPI>('subtitle');
    if (!subtitle) return;
    const subtitleUrl = URL.createObjectURL(
      new Blob([DEMO_SUBTITLE], { type: 'text/vtt' }),
    );
    void subtitle
      .load({
        src: subtitleUrl,
        lang: 'zh',
        label: '测试字幕',
        default: true,
      })
      .catch((error: unknown) => {
        console.warn('[nova-native] subtitle load failed', error);
      });
  };

  player.on('timeupdate', (currentTime) => updateStatus(currentTime));
  player.on('loadedmetadata', () => {
    updateStatus();
    loadDemoContent();
  });
  player.on('playing', () => {
    // 原生首帧已上屏：撤掉不透明兜底，露出视频子窗口
    if (bridge) setNativeFallback(null);
  });
  player.on('fullscreenchange', (isFullscreen) => {
    document.body.classList.toggle('is-fullscreen', Boolean(isFullscreen));
  });
  // 网页全屏：播放器 fixed 铺满视口，宿主标题栏/侧栏必须让位
  // （不透明侧栏会盖住窗口底层的原生视频子窗口）
  player.on('webFullscreenChange', (payload) => {
    document.body.classList.toggle(
      'is-webscreen',
      Boolean(payload.isWebFullscreen),
    );
  });
  player.on('error', (error) => {
    const record =
      typeof error === 'object' && error !== null
        ? (error as { message?: unknown })
        : null;
    const message = String(record?.message ?? error);
    setStatus(`播放错误：${message}`, true);
    // 原生进程崩溃后子窗口已销毁，必须用不透明层兜住视频区域
    if (bridge) {
      setNativeFallback(`原生播放进程异常：${message}`, true);
    }
  });

  if (videoUrl) {
    setStatus(bridge ? '原生后端加载中…' : '纯 Web 后端加载中…');
    await player.load(videoUrl, { autoplay: true });
    loadDemoContent();
    updateStatus();
  } else {
    setStatus(bridge ? '原生后端就绪 · 未选择视频' : '纯 Web 后端就绪 · 未选择视频');
  }
}

void bootstrap().catch((error: unknown) => {
  console.error('[nova-native] bootstrap failed', error);
  const message = error instanceof Error ? error.message : String(error);
  setStatus(`启动失败：${message}`, true);
  setNativeFallback(`播放器启动失败：${message}`, true);
  // 启动失败也要撤掉遮罩，否则错误信息被盖住（兜底层本身不透明）
  removeBootMatte();
});

/** 右侧面板 tab 切换（评论/选集，内容 TODO） */
function setupSidePanelTabs(): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('.panel-tab');
  // 两个面板结构不同（评论是 .panel-empty，选集是 .panel-playlist），
  // 只按 data-panel 取，否则选集面板永远不会被显示出来
  const panels = document.querySelectorAll<HTMLElement>('[data-panel]');
  if (tabs.length === 0 || panels.length === 0) return;

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      if (!target) return;
      tabs.forEach((item) => {
        item.classList.toggle('is-active', item === tab);
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== target;
      });
    });
  });
}

setupSidePanelTabs();

/**
 * 右侧视频列表 / 选集
 *
 * 数据全部来自播放器自身的播放列表 API（getPlaylist / getCurrentIndex /
 * switchTo）与 episodeChange / playlistChange 事件；上一集/下一集按钮由
 * 控制栏内置组件在列表长度 > 1 时自动出现，不在这里重复实现。
 */
function setupPlaylist(player: VideoPlayer): void {
  const shell = window.novaShell;
  const listEl = document.getElementById('playlist');
  const countEl = document.getElementById('playlist-count');
  if (!listEl) return;

  const activateEpisodesTab = (): void => {
    document
      .querySelector<HTMLButtonElement>('.panel-tab[data-tab="episodes"]')
      ?.click();
  };

  const render = (): void => {
    const items = player.getPlaylist();
    const current = player.getCurrentIndex();
    listEl.textContent = '';
    if (countEl) {
      countEl.textContent =
        items.length > 0 ? `${current + 1} / ${items.length}` : '未选择视频';
    }
    if (items.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'playlist-empty';
      empty.textContent = '点击「打开本地文件」选择视频，列表会出现在这里';
      listEl.appendChild(empty);
      return;
    }
    items.forEach((item, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `playlist-item${index === current ? ' is-active' : ''}`;
      const order = document.createElement('span');
      order.className = 'playlist-index';
      order.textContent = String(index + 1).padStart(2, '0');
      const name = document.createElement('span');
      name.className = 'playlist-name';
      name.textContent = item.title || `视频 ${index + 1}`;
      button.append(order, name);
      button.addEventListener('click', () => {
        void player.switchTo(index);
      });
      li.appendChild(button);
      listEl.appendChild(li);
    });
  };

  const pick = async (): Promise<void> => {
    if (!shell?.pickVideos) {
      setStatus('当前环境没有文件选择桥（仅 Electron 壳可用）', true);
      return;
    }
    try {
      const files = await shell.pickVideos();
      if (files.length === 0) return;
      appendToPlaylist(
        player,
        files.map((file) => ({ src: file.url, title: file.name })),
      );
      activateEpisodesTab();
    } catch (error) {
      console.error('[nova-native] pick videos failed', error);
      setStatus('选择本地文件失败', true);
    }
  };

  document
    .getElementById('open-files')
    ?.addEventListener('click', () => void pick());
  document
    .getElementById('open-files-panel')
    ?.addEventListener('click', () => void pick());

  player.on('episodeChange', render);
  player.on('playlistChange', render);
  render();
}

/**
 * 添加网络视频：URL 直链（HLS / DASH / FLV / 普通文件）或 MediaManifest JSON。
 *
 * JSON 走对象模式，整段清单作为源的 src 字符串交给原生桥；播放器核心识别
 * 首字符 "{" 后改用 loadManifest 命令下发，不经过 URL 路径转换。
 */
function setupAddMedia(player: VideoPlayer, nativeAvailable: boolean): void {
  const dialog = document.getElementById(
    'add-media-dialog',
  ) as HTMLDialogElement | null;
  const form = document.getElementById('add-media-form') as HTMLFormElement | null;
  if (!dialog || !form) return;

  const modeButtons = [
    ...form.querySelectorAll<HTMLButtonElement>('.add-media-mode'),
  ];
  const fieldUrl = form.querySelector<HTMLElement>('[data-field="url"]');
  const fieldJson = form.querySelector<HTMLElement>('[data-field="json"]');
  const urlInput = form.querySelector<HTMLInputElement>('#add-media-url');
  const jsonInput = form.querySelector<HTMLTextAreaElement>('#add-media-json');
  const titleInput = form.querySelector<HTMLInputElement>('#add-media-title');
  const errorEl = form.querySelector<HTMLElement>('#add-media-error');
  const jsonPick = form.querySelector<HTMLButtonElement>('#add-media-json-pick');
  const jsonFileInput = form.querySelector<HTMLInputElement>('#add-media-json-file');
  const jsonFileName = form.querySelector<HTMLElement>('#add-media-json-file-name');
  if (
    !fieldUrl ||
    !fieldJson ||
    !urlInput ||
    !jsonInput ||
    !titleInput ||
    !errorEl ||
    !jsonPick ||
    !jsonFileInput ||
    !jsonFileName
  ) {
    return;
  }

  let mode: 'url' | 'json' = 'url';

  const showError = (message: string): void => {
    errorEl.textContent = message;
    errorEl.hidden = message.length === 0;
  };

  const setMode = (next: 'url' | 'json'): void => {
    mode = next;
    fieldUrl.hidden = mode !== 'url';
    fieldJson.hidden = mode !== 'json';
    modeButtons.forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    showError('');
    (mode === 'url' ? urlInput : jsonInput).focus();
  };

  const open = (preset: 'url' | 'json' = 'url'): void => {
    showError('');
    /* 允许重复选择同一个文件（change 只在新文件不同时触发） */
    jsonFileInput.value = '';
    setMode(preset);
    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => {
      (mode === 'url' ? urlInput : jsonInput).focus();
    });
  };

  const submit = (): void => {
    const title = titleInput.value.trim();

    if (mode === 'url') {
      const url = urlInput.value.trim();
      if (!url) {
        showError('请填写视频地址');
        return;
      }
      /* 直接粘贴 JSON 时自动按清单处理，避免用户切错模式 */
      if (url.startsWith('{')) {
        addJson(url);
        return;
      }
      appendToPlaylist(player, [
        { src: url, title: title || inferTitleFromUrl(url) },
      ]);
    } else {
      addJson(jsonInput.value.trim());
      return;
    }

    dialog.close();
    document
      .querySelector<HTMLButtonElement>('.panel-tab[data-tab="episodes"]')
      ?.click();
  };

  const addJson = (raw: string): void => {
    if (!nativeAvailable) {
      showError('JSON 清单需要 Windows 原生播放进程；当前后端请使用视频 URL');
      return;
    }
    if (!raw) {
      showError('请粘贴或选择 MediaManifest JSON 文件');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      showError(
        `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      showError('JSON 顶层必须是 MediaManifest 对象');
      return;
    }
    const manifestTitle = (parsed as { title?: unknown }).title;
    const title =
      titleInput.value.trim() ||
      (typeof manifestTitle === 'string' && manifestTitle.trim()
        ? manifestTitle.trim()
        : `JSON 清单 ${player.getPlaylist().length + 1}`);
    appendToPlaylist(player, [{ src: raw, title }]);
    dialog.close();
    document
      .querySelector<HTMLButtonElement>('.panel-tab[data-tab="episodes"]')
      ?.click();
  };

  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      setMode(button.dataset.mode === 'json' ? 'json' : 'url');
    });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  form
    .querySelector('#add-media-cancel')
    ?.addEventListener('click', () => dialog.close());

  /**
   * 写入选中的 JSON 文件内容（文件名回填标题 / 文件名提示）
   */
  const applyJsonFile = (name: string, text: string): void => {
    showError('');
    jsonFileName.textContent = name;
    if (!titleInput.value.trim()) {
      titleInput.value = name.replace(/\.json$/i, '');
    }
    jsonInput.value = text;
    jsonInput.focus();
  };

  /**
   * 选择 JSON 清单文件
   *
   * 优先走主进程 IPC（对话框挂在同一个应用窗口上，并按类型记住上次目录）；
   * 纯 Web 环境没有窗口能力桥时回退到渲染层 `<input type="file">`。
   */
  const pickJsonFile = async (): Promise<void> => {
    const shell = window.novaShell;
    if (!shell?.pickJson) {
      jsonFileInput.click();
      return;
    }
    try {
      const picked = await shell.pickJson();
      if (!picked) return;
      applyJsonFile(picked.name, picked.text);
    } catch (error) {
      showError(
        `读取文件失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  jsonPick.addEventListener('click', () => void pickJsonFile());

  jsonFileInput.addEventListener('change', () => {
    const file = jsonFileInput.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((text) => applyJsonFile(file.name, text))
      .catch((error: unknown) => {
        showError(
          `读取文件失败：${error instanceof Error ? error.message : String(error)}`,
        );
      });
  });

  document
    .getElementById('add-media-open')
    ?.addEventListener('click', () => open('url'));
  document
    .getElementById('add-media-panel')
    ?.addEventListener('click', () => open('url'));
}
