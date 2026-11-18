# @lumina/framework

Lumina 前端框架核心：响应式信号、h() VNode、组件生命周期、控制流、Context、状态、SSR、工具函数。

使用文档（API 说明 + 用法示例）：[docs/API.md](./docs/API.md)

## 入口

- `@lumina/framework`：core + types + utils + error
- `@lumina/framework/core`
- `@lumina/framework/core/internal-dom` / `core/internal`（编译产物运行时）
- `@lumina/framework/types`

## 快速规则

- 文本：`() => value`
- 条件：`Show` / `Switch` / `Match`
- 列表：`For`
- 引用：`useTemplateRef` + `ref: "key"`
- 副作用：`onEffect(lifecycle, fn)`

编译插件 `vite-plugin-lumina-compile-v2` 必需。

## 许可

MIT
