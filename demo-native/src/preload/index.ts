import { contextBridge, ipcRenderer } from 'electron';
import { exposeNativePlayerBridge } from '@themelios/nova-native/preload';

/*
 * 原生 exe 与跨进程 SetParent 打洞仅 Windows 可用；其它平台不注入 bridge，
 * 播放器据此回落 HTML5/Web 后端。
 */
if (process.platform === 'win32') {
  exposeNativePlayerBridge({
    contextBridge,
    ipcRenderer: {
      send: (channel: string, ...args: unknown[]): void => {
        ipcRenderer.send(channel, ...args);
      },
      on: (channel: string, listener: (event: unknown, payload: unknown) => void): void => {
        ipcRenderer.on(channel, listener);
      },
      removeListener: (
        channel: string,
        listener: (event: unknown, payload: unknown) => void,
      ): void => {
        ipcRenderer.removeListener(channel, listener);
      },
    },
  });
}

/**
 * 窗口能力桥：全屏必须走宿主窗口（win.setFullScreen），
 * 浏览器元素全屏会让粘贴在窗口上的原生画面子窗口失配。
 * 另外窗口是无边框透明窗口，最小化/最大化/关闭也要由渲染层按钮下发。
 */
const SHELL_SET_FULLSCREEN = 'nova-shell:set-fullscreen';
const SHELL_FULLSCREEN_STATE = 'nova-shell:fullscreen-state';
const SHELL_PICK_VIDEOS = 'nova-shell:pick-videos';
const SHELL_PICK_JSON = 'nova-shell:pick-json';

export interface PickedVideo {
  path: string;
  url: string;
  name: string;
}

/** 选择到的 JSON 清单文件（content 为 UTF-8 文本） */
export interface PickedJsonFile {
  path: string;
  name: string;
  text: string;
}

let shellFullscreen = false;
const fullscreenHandlers = new Set<(active: boolean) => void>();

ipcRenderer.on(SHELL_FULLSCREEN_STATE, (_event, active: unknown) => {
  shellFullscreen = active === true;
  for (const handler of fullscreenHandlers) handler(shellFullscreen);
});

contextBridge.exposeInMainWorld('novaShell', {
  platform: process.platform,
  setFullscreen(flag: boolean): void {
    // 乐观更新：窗口状态事件是异步回推的，避免连点时读到旧值
    shellFullscreen = flag === true;
    ipcRenderer.send(SHELL_SET_FULLSCREEN, flag === true);
  },
  isFullscreen(): boolean {
    return shellFullscreen;
  },
  onChange(handler: (active: boolean) => void): () => void {
    fullscreenHandlers.add(handler);
    return () => {
      fullscreenHandlers.delete(handler);
    };
  },
  /** 打开系统文件选择框，返回选中的本地视频（取消时为空数组） */
  pickVideos(): Promise<PickedVideo[]> {
    return ipcRenderer.invoke(SHELL_PICK_VIDEOS) as Promise<PickedVideo[]>;
  },
  /**
   * 打开系统文件选择框选择 MediaManifest JSON 清单（取消时返回 null）
   *
   * 与本地视频选择同一套「记住上次目录」逻辑；用 IPC 而不是渲染层
   * `<input type="file">`，保证对话框挂在同一个应用窗口上。
   */
  pickJson(): Promise<PickedJsonFile | null> {
    return ipcRenderer.invoke(SHELL_PICK_JSON) as Promise<PickedJsonFile | null>;
  },
});
