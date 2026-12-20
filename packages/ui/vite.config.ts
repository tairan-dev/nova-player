import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { resolve } from "path";
import themeliosCompileV2 from "../../plugins/vite-plugin-themelios-compile-v2";

/** 框架包整体外置：产物只保留 import，绝不把框架代码打进组件包 */
const frameworkExternal = /^@themelios\/framework(\/.*)?$/;

export default defineConfig({
  plugins: [
    themeliosCompileV2(),
    dts({
      root: __dirname,
      include: ["src/**/*", "../../vite-env.d.ts"],
      exclude: ["**/*.test.ts"],
      insertTypesEntry: true,
      entryRoot: "src",
      rollupTypes: false,
    }),
  ],
  css: {
    preprocessorOptions: {
      scss: { api: "modern-compiler" },
    },
  },
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      formats: ["es"],
    },
    rollupOptions: {
      // 框架包外置（含 @themelios/framework/core、/types、/core/internal-dom 等子路径）
      external: [frameworkExternal, "lottie-web"],
      output: {
        format: "es",
        /**
         * 按模块产出：src 下每个模块各自输出一个 JS 文件
         * （dist/index.js、dist/components/Button.js、dist/shared.js、dist/icons.js…），
         * 消费方可以直接按组件子路径引入，只加载该组件及其依赖的共享模块。
         */
        preserveModules: true,
        preserveModulesRoot: resolve(__dirname, "src"),
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: "assets/[name].[ext]",
      },
    },
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    sourcemap: false,
    minify: false,
  },
});
