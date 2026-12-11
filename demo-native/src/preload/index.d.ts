import type { NativePlayerTransport } from '@lumina/nova-native/protocol';

declare global {
  interface Window {
    luminaNative: NativePlayerTransport;
  }
}

export {};