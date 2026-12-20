import { defineConfig } from "vite";
import { resolve } from "path";
import themeliosCompileV2 from "../../../plugins/vite-plugin-themelios-compile-v2";

export default defineConfig({
  root: resolve(__dirname),
  publicDir: false,
  plugins: [themeliosCompileV2()],
  server: { port: 8687, open: true },
  build: { outDir: resolve(__dirname, "dist"), emptyOutDir: true },
});
