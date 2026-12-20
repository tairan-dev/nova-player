import type { NativePlayerTransport } from '@themelios/nova-native/protocol';

declare global {
  interface Window {
    themeliosNative: NativePlayerTransport;
  }
}

export {};