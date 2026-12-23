# Themelios 播放器 UI 组件规范

本文档规定播放器/插件使用 `@themelios/ui` 与 Themelios 框架的标准写法，以及样式、主题、类名和验收要求。迁移必须按本规范执行，不允许半迁移。

## 1. 类名规范

| 范围 | 规则 |
|---|---|
| 组件库内部 | 只用 `lui` / `lui-*`，不得出现 `nova-player-*`、插件业务类 |
| 播放器业务 | 业务包裹类统一 `nova-player-*` |
| 插件业务 | 插件自己的前缀（如 `nova-docker`、`danmaku-*`） |
| 禁止 | 新增 `ui` / `ui-*` 类名；迁移后的 DOM 不得出现旧 `ui-*` |

业务覆盖组件库样式时，必须写在业务作用域内：

```scss
.nova-player-ctrl-setting-box {
  .lui-switch-label { font-size: 12px; }
  .lui-checkbox-name { color: #fff; }
}
```

禁止全局裸写 `.lui-*`，禁止改 `@themelios/ui` 内部样式来适配播放器。

## 2. 哪些组件要替换

- **只替换原类名为 `ui` / `ui-*` 的组件**：Checkbox、Switch、Radio、Slider、Select、Dropdown、Menu、Dialog、Panel、Tabs、Collapse、Progress、LongList、Swiper 等。
- **不要为了“都用组件库”强行替换非 `ui` 前缀的业务组件**。典型：视频进度条 `ProgressBar` 是播放器自写业务组件，组件库没有等价实现；强行替换会导致样式/行为不可能 100% 一致，禁止替换。
- 只有组件库存在等价组件，且能保持原外观/行为 100% 一致时，才允许替换。

## 3. 框架写法

### 文本

```ts
h("span", {}, () => props.name ?? "")
```

### 条件

```ts
h(Show, { when: () => Boolean(props.open), fallback: h("div", {}, "empty") }, content)
```

**注意**：`h(Show, { when, children })` 不生效，`h()` 会用可变参数覆盖 `props.children`。`Show/Match/Switch` 的内容必须作为可变参数传入。

### 列表

```ts
h(For, {
  each: () => items.value,
  key: (item) => item.id,
  render: (item) => h("li", {}, item.name),
})
```

### 引用

```ts
const el = useTemplateRef<HTMLDivElement>(lifecycle, "box");
onEffect(lifecycle, () => el.value?.focus());
return h("div", { ref: "box" });
```

### 副作用

只用 `onEffect(lifecycle, fn)`，不要 `setTimeout`、回调 ref、`querySelector`、手动 `classList` 同步响应式状态。

### 禁止

- `props.name ?? ""` 直接当静态文本子节点；
- `cond ? h(...) : null` 结构；
- `list.map(...)` 渲染；
- 回调 ref `ref: (el) => ...`；
- setup 里直接读 `.value` 当响应式；
- 未启用 `vite-plugin-themelios-compile-v2`。

## 4. Checkbox 规范

- 组件：`import { Checkbox as LuiCheckbox } from "@themelios/ui"`。
- 属性：`value`（不是 `checked`）、`name`（不是 `label`）。
- 挂载 API：`onCheckboxMounted(api => { x = { setChecked: api.setValue } })`。
- 受控同步：`onEffect(lifecycle, ...)` 调 `setValue`。
- 设置面板在 `font-size: 0` 容器内，必须显式 `font-size`；固定深色面板在业务作用域覆盖 `--nova-*` 或文字颜色。

## 5. 主题规范

- 使用播放器已有 `--nova-*` 变量与 `html[data-theme='dark']` 契约。
- 固定深色面板在面板作用域内覆盖 `--nova-*`，不要新增 `.lui-theme-dark` 之类全局主题类。
- 组件库只提供通用样式，不感知播放器主题。

## 6. 样式分离

- `@themelios/ui`：通用组件样式，禁止引用业务类。
- 播放器/插件：业务布局、定位、面板尺寸、主题覆盖，只写业务类作用域内的覆盖。
- 旧 `ui.scss`：迁移完成后删除，不得把它的选择器整体重命名为 `.lui-*` 来冒充组件库样式。

## 7. 100% 外观一致

- 以原播放器为基线：DOM 结构、类名、字号、颜色、间距、选中态、深色面板必须一致。
- 不引入全局 reset/主题变量覆盖来“大致对齐”。
- 每个面板/控制栏迁移后对比原界面；不一致先修样式再继续。

## 8. 验收

每个模块迁移后必须：

1. `rg` 检查该模块不再有 `ui-*` 残留；
2. `pnpm --filter nova-video-player run typecheck`；
3. `pnpm --filter nova-video-player run build`；
4. 真实播放器界面检查（设置面板、控制栏、弹幕设置等）；
5. 通过后才提交；半迁移不得提交。

## 9. 当前已知约束

- `Show/Match` 只挂载 `children[0]`，多子节点用 `h("fragment", {}, ...)` 包裹；
- 组件标签的标识符/成员表达式子节点会被编译成 `_reactiveText`，VNode 插槽要用内联 `h()` 或函数调用传入；
- 编译插件是 v2，内部两阶段：`transformV2` 骨架化 + `transformCode` 收尾。
