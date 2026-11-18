# Lumina 框架标准文档

本文档描述框架的真实模型、响应式契约、编译规则、组件写法与常见坑，最后附完整 API 索引。依据 `src/core`、`src/utils`、`src/error`、编译插件源码整理。

## 1. 快速开始

```ts
import {
  h, defineComponent, signal, onEffect, useTemplateRef, Show,
} from "@lumina/framework/core";

const Counter = defineComponent<{ title: string }>((props, lifecycle) => {
  const count = signal(0);
  const label = useTemplateRef<HTMLSpanElement>(lifecycle, "label");

  onEffect(lifecycle, () => {
    if (label.value) label.value.textContent = String(count.value);
  });

  return h("div", { class: "counter" },
    h(Show, {
      when: () => Boolean(props.title),
      children: h("h3", {}, () => props.title),
    }),
    h("button", { onClick: () => (count.value += 1) }, "+"),
    h("span", { ref: "label" }),
  );
});

mount(h(Counter, { title: "Demo" }), document.getElementById("app")!);
```

## 2. 核心模型

- `defineComponent(setup)`：setup 在组件创建时同步执行一次，返回 VNode，框架负责挂载/更新/销毁。
- `h()`：构建 VNode；子节点中的函数会转成 `__reactive_text`，由 effect 在挂载后自动更新。
- props：`h()` 会调用 `maybeReactiveProps`。
  - 普通值：按创建时的值透传（快照）。
  - 直接传 `Signal` 或编译后的 `_rp(() => expr)`：读取 `props.x` 时惰性求值/解包，在 effect/getter 内读取会建立依赖。
  - 事件回调、普通函数 props：原样返回。
- 响应式：`signal` / `computed` / `effect`；组件内用 `onEffect(lifecycle, fn)` 绑定生命周期。
- 结构：必须用 `Show/Switch/Match/Dynamic/For`，`h()` 不会因三元表达式重新执行。

## 3. 响应式契约

| 写法 | 是否更新 | 说明 |
|---|---|---|
| `h('span', {}, () => sig.value)` | 是 | 函数子节点 → `__reactive_text` |
| `h('span', {}, sig.value)` | 编译后是 | 编译插件包装动态表达式；手写/未编译是快照 |
| `h(Show, { when: () => sig.value })` | 是 | 控制流 effect |
| `cond ? h(A) : h(B)` | 否 | 只构建一次 |
| `list.map(...)` | 否 | 只展开一次；用 `For` |
| `props.x`（普通值） | 否 | 快照 |
| `props.x`（传 Signal/_rp） | 在 effect/getter 内是 | props 代理解包 |
| setup 内 `sig.value` | 否 | 只是读取快照 |

## 4. 组件写法

### 文本

```ts
h("span", {}, () => props.name ?? "")
```

### 条件

```ts
h(Show, {
  when: () => Boolean(props.open),
  children: h("div", {}, "content"),
  fallback: h("div", {}, "empty"),
})
```

### 多分支

```ts
h(Switch, {},
  h(Match, { when: () => mode.value === "a" }, aView),
  h(Match, { when: () => mode.value === "b" }, bView),
  fallbackView,
)
```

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
onEffect(lifecycle, () => { el.value?.focus(); });
return h("div", { ref: "box" });
```

### 副作用

```ts
onEffect(lifecycle, () => {
  el.value!.textContent = String(count.value);
});
```

## 5. 编译器

`vite-plugin-lumina-compile-v2` 必需；没有它，signal 更新不会反映到 DOM。

两阶段：

1. v2：静态骨架化，h() 静态结构 → `_tmpl2(parts, roots)` + 动态洞（text/attr/child/event/ref/content/directive/attrs）。
2. v1：属性/事件/ref/内容/子节点洞、组件动态 props → `_rp`、静态提升。

已验证的子节点规则：

- 静态字面量：不包装；
- 零参箭头：`_reactiveText(fn)`；
- `t()` 调用：`_reactiveText(() => t(...))`；
- 可能返回 VNode 的三元/逻辑表达式：不包装；
- 普通 CallExpression：不包装；
- 其他动态表达式：`_reactiveText(() => expr)`。

## 6. 生命周期与挂载

- 顺序：`onBeforeMount/onBeforeDestroy` 父先子后；`onMounted/onDestroyed` 子先父后。
- `onMounted` 时 ref 已就绪。
- `applyAttrs` 顺序：`bindRef` → `__events` → `__reactiveAttrs` → `v-*` 指令 → 其他属性 → cleanups。
- SSR：`renderToString` 输出骨架 HTML；`hydrate` 复用并校验结构，`getHydrationMismatchCount()` 返回不匹配数。

## 7. Context 与状态

- `createContext` 无响应式；`createReactiveContext` 返回惰性 Proxy，字段读取时求值并解包 Signal。
- Provider 查找：VNode `__providers`/`__parent` 链 + 全局 Provider 栈（最大深度 100）。
- `provide(providers, childFn)` 解决 h() 参数先求值导致的时序问题。
- 状态：`createTypedStateManager` + `useReactiveState` 获取 Signal；`useState` 是旧命令式包装。

## 8. 常见坑

1. **设置面板字号继承 0**：面板在 `font-size:0` 容器内，组件文字必须显式 `font-size`。
2. **固定深色面板**：`.ui-dark`/深色面板不会自动拥有 `--nova-*` 深色值；要在面板作用域内覆盖 token。
3. **props 不是永远响应式**：普通值就是快照，只有 Signal/_rp 才响应式。
4. **回调 ref**：用 `useTemplateRef` + `ref: "key"`。
5. **三元结构**：用 `Show/Switch`。
6. **map 列表**：用 `For`。
7. **编译器未启用**：事件能触发但 DOM 不更新。

## 9. API 索引

- 渲染：`h`、`defineComponent`、`Fragment`、`when`、`each`、`show`、`SVG_TAGS`
- 控制流：`For`、`Show`、`Match`、`Switch`、`Dynamic`、`isFlowComponent`
- 响应式：`signal`、`computed`、`effect`、`batch`、`untracked`、`onEffect`、`action`、`createModel`
- 引用：`useTemplateRef`、`ref`（deprecated）
- Context：`createContext`、`createReactiveContext`、`useContext`、`provide`、`saveContext`、`restoreContext`
- 状态：`createStateManager`、`createTypedStateManager`、`useReactiveState`、`useState`
- 事件/钩子：`createTypedEventBus`、`createEventBus`、`createHookSystem`
- i18n：`t`、`setLocale`、`getLocale`、`registerLocale`、`subscribeLocale`、`isI18nEnabled`、`initI18n`、`localeSignal`
- 挂载/SSR：`mount`、`materialize`、`applyAttrs`、`destroy`、`invokeLifecycle`、`hydrate`、`getHydrationMismatchCount`、`renderToString`、`serializeSkeletonAttr`
- 标准化：`camelToKebab`、`normalizeStyleValue`、`normalizeStyle`、`normalizeClass`、`serializeStyle`、`applyStyle`
- 工具：`formatTime`、`rafTimeout`、`cancelRaf`、`rafInterval`、`clearRafInterval`、`dom`、`isServer`、`isBrowser`、`createSSRConfig`、`safeResizeObserver`、`safeIntersectionObserver`、`deepMerge`、`smartMerge`、`Logger`、`createLogger`、`clearStyle`
- 警告/错误：`WarnSource`、`ErrorSource`、`onFrameworkError`、`onFrameworkWarning`、`warn`、`reportError`、`safeCall`、`safeAsyncCall`、`assertWarn`、`isDev`、`ErrorLevel`、`ErrorType`、`ErrorHandler`、`globalErrorHandler`、`createErrorHandler`、`createSafeCall`
- 指令：`directive`、`getDirective`
- 编译运行时：`_rp`、`_frag`、`_tmpl2`、`_createStaticEl`、`_createEl`、`_createSvgEl`、`_createFragment`、`_createComp`、`_createCompPure`、`_cloneHoisted`、`_tmpl`、`_reactiveText`、`_reactiveTemplate`

## 10. 播放器组件写法（实测统计）

`packages/player/src/components`：`useTemplateRef` 120 次、`onEffect` 16 次、`h(Show)` 9 次、`h(For)` 18 次、字符串 ref 81 次、回调 ref 4 次、`classList` 50 次、`setTimeout` 6 次。

主流写法是 `useTemplateRef` + 字符串 ref + `Show/For` + `onEffect`；回调 ref / setTimeout 是少量残留。

## 11. 尚未覆盖

`hydrate` 完整游标分支、`transformV2` 事件/ref/指令洞细节、播放器 46 个组件逐个核对。文档不把这些写成已验证结论。
