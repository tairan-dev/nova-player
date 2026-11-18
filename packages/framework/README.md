# @lumina/framework

Lumina 前端框架核心：响应式信号、h() VNode、组件生命周期、控制流、Context、状态、SSR、工具函数。

- 完整规范与 API 索引：[docs/API.md](./docs/API.md)
- 入口：`@lumina/framework`、`@lumina/framework/core`、`internal-dom`、`internal`、`types`

## 必须遵守

1. 文本：`() => value`
2. 条件：`Show/Switch/Match`
3. 列表：`For`
4. 引用：`useTemplateRef` + `ref: "key"`
5. 副作用：`onEffect(lifecycle, fn)`
6. props：普通值是快照；Signal/_rp 才响应式

## 编译插件

class/style/文本响应式依赖 `vite-plugin-lumina-compile-v2`；未启用时 signal 不更新 DOM。

## SSR

`renderToString` / `hydrate` / `getHydrationMismatchCount`。

## 许可

MIT
