import {
  NATIVE_PLAYER_CHANNELS,
  NATIVE_PLAYER_GLOBAL,
  type NativePlayerCommand,
  type NativePlayerHostMessage,
  type NativePlayerTransport,
} from './protocol';

/** Electron ipcRenderer 的最小结构，避免包本身依赖 electron 类型 */
export interface PreloadIpcRenderer {
  send(channel: string, ...args: unknown[]): void;
  on(
    channel: string,
    listener: (event: unknown, payload: unknown) => void,
  ): void;
  removeListener(
    channel: string,
    listener: (event: unknown, payload: unknown) => void,
  ): void;
}

export interface PreloadContextBridge {
  exposeInMainWorld(key: string, api: unknown): void;
}

export interface ExposeNativePlayerOptions {
  key?: string;
  channels?: { command: string; event: string };
}

/**
 * 在 preload 中暴露播放器传输对象：
 *
 *   exposeNativePlayerBridge({ contextBridge, ipcRenderer });
 *
 * 页面侧用 createNativeMediaBridge(window.themeliosNative) 即可接管播放。
 */
export function exposeNativePlayerBridge(
  deps: { contextBridge: PreloadContextBridge; ipcRenderer: PreloadIpcRenderer },
  options: ExposeNativePlayerOptions = {},
): void {
  const channels = options.channels ?? NATIVE_PLAYER_CHANNELS;
  const transport: NativePlayerTransport = {
    send(command: NativePlayerCommand): void {
      deps.ipcRenderer.send(channels.command, command);
    },
    onEvent(handler: (message: NativePlayerHostMessage) => void): () => void {
      const listener = (_event: unknown, payload: unknown): void => {
        handler(payload as NativePlayerHostMessage);
      };
      deps.ipcRenderer.on(channels.event, listener);
      return () => deps.ipcRenderer.removeListener(channels.event, listener);
    },
  };

  deps.contextBridge.exposeInMainWorld(options.key ?? NATIVE_PLAYER_GLOBAL, transport);
}