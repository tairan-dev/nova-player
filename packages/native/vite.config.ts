import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { resolve } from 'path';

/** main / preload 只在 Node / Electron 侧执行，构建期一律外置 */
const nodeBuiltins = [
  'child_process',
  'events',
  'fs',
  'os',
  'path',
  'stream',
  'url',
  'util',
];

export default defineConfig({
  base: './',
  plugins: [
    dts({
      include: ['src/**/*'],
      insertTypesEntry: true,
      entryRoot: 'src',
    }),
  ],
  build: {
    target: 'es2020',
    minify: false,
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        main: resolve(__dirname, 'src/main.ts'),
        preload: resolve(__dirname, 'src/preload.ts'),
        protocol: resolve(__dirname, 'src/protocol.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        format === 'cjs' ? `${entryName}.cjs` : `${entryName}.js`,
    },
    rollupOptions: {
      external: [/^node:/, ...nodeBuiltins],
    },
  },
});