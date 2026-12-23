import { defineConfig } from 'vite';
import path from 'node:path';
import themeliosCompileV2 from '../plugins/vite-plugin-themelios-compile-v2';

/**
 * 生产构建验证 demo：全部通过 workspace 包名导入构建产物
 * （@themelios/framework / nova-video-player / @themelios/plugins），无任何路径别名。
 */
export default defineConfig({
  root: path.resolve(__dirname),
  plugins: [themeliosCompileV2() as never],
  build: {
    target: 'esnext',
  },
});
