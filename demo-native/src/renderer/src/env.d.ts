/// <reference types="vite/client" />

/**
 * 渲染层环境声明
 *
 * electron-vite 的渲染进程用 Vite 处理样式与静态资源；tsconfig.web 只 include
 * `src/renderer/**`，拿不到根 vite-env，CSS 副作用导入会报 TS2882。
 * 这里显式引用 vite/client 类型（含 `*.css` 等模块声明）。
 */
