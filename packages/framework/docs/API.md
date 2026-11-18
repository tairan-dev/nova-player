# Lumina 框架使用文档

本文档面向使用框架开发组件/页面的人，说明每个 API 的用途、参数、返回值和典型用法。

## 1. 安装与入口

```ts
import {
  h, defineComponent, signal, onEffect, useTemplateRef, Show, For,
} from "@lumina/framework/core";
```

入口：

- `@lumina/framework`：core + types + utils + error
- `@lumina/framework/core`：渲染、响应式、控制流、Context、状态、i18n、mount/SSR
- `@lumina/framework/core/internal-dom`、`core/internal`：编译产物运行时，业务不要手写
- `@lumina/framework/types`：VNode/组件/信号类型

构建时必须启用 `vite-plugin-lumina-compile-v2`，否则 signal 变化不会更新 DOM。

## 2. 组件基础

### defineComponent

```ts
const Button = defineComponent<{ text: string; onClick?: () => void }>(
  (props, lifecycle) => {
    lifecycle.onMounted = () => console.log("mounted");
    return h("button", { onClick: props.onClick }, () => props.text);
  },
);
```

- `props`：父组件传入的属性。普通值是创建时的快照；传 `Signal` 或编译后的 `_rp` 才是响应式，且要在 effect/getter 内读取。
- `lifecycle.onMounted`：挂载后执行，此时 DOM/ref 已就绪。
- `lifecycle.onDestroyed`：销毁后执行，用于清理。
- `lifecycle.emit("change", value)`：触发父组件的 `onChange`。
- `lifecycle.expose(api)`：暴露方法给父组件 ref。

### h

```ts
h("div", { class: "box" }, "text")
h(Button, { text: "OK", onClick: handleClick })
h("span", {}, () => count.value) // 响应式文本
```

- 第一个参数：标签名或组件。
- 第二个参数：属性对象；`class` 支持字符串/数组/对象，`style` 支持字符串/对象，`onXxx` 是事件，`ref` 是引用。
- 后续参数：子节点。函数子节点会被当作响应式文本，signal 变化时自动更新。

## 3. 响应式 API

### signal

```ts
const count = signal(0);
count.value;        // 读取
count.value = 1;    // 写入
count.peek();       // 读取但不建立依赖
count.subscribe((v) => console.log(v)); // 订阅
```

### computed

```ts
const double = computed(() => count.value * 2);
double.value; // 依赖 count，自动缓存/更新
```

### effect

```ts
const dispose = effect(() => {
  console.log(count.value);
  return () => console.log("cleanup");
});
dispose(); // 销毁
```

- 首次同步执行。
- 回调内读取的 signal 变化时重跑。
- 返回清理函数，在下一次执行前/销毁时调用。

### onEffect

```ts
onEffect(lifecycle, () => {
  el.value!.textContent = String(count.value);
});
```

- 挂载/水合后启动，首次同步执行。
- 销毁时自动清理。
- 只在回调内读 `.value` 才建立依赖；setup 里直接读是快照。

### batch / untracked

```ts
batch(() => { a.value = 1; b.value = 2; }); // 合并刷新
untracked(() => a.value + b.value);          // 读取但不订阅
```

## 4. 控制流

### Show

```ts
h(Show, {
  when: () => Boolean(props.open),
  children: h("div", {}, "content"),
  fallback: h("div", {}, "empty"),
});
```

### For

```ts
h(For, {
  each: () => items.value,
  key: (item) => item.id,
  render: (item) => h("li", {}, item.name),
});
```

- `each` 可以是 Signal、getter 或数组。
- 同一 key 不重新 render；新增/删除/移动由框架处理。

### Switch / Match

```ts
h(Switch, {},
  h(Match, { when: () => mode.value === "a" }, viewA),
  h(Match, { when: () => mode.value === "b" }, viewB),
  fallbackView,
);
```

### Dynamic

```ts
h(Dynamic, { component: () => currentComponent.value, someProp: 1 });
```

## 5. 模板引用

```ts
const inputRef = useTemplateRef<HTMLInputElement>(lifecycle, "input");
onEffect(lifecycle, () => inputRef.value?.focus());
return h("input", { ref: "input" });
```

- 挂载后 `value` 是 DOM 元素，销毁后为 `null`。
- 不要用回调 ref 或 `document.querySelector`。

## 6. Context

```ts
const Theme = createContext<"light" | "dark">("light");

// 父组件提供
h("div", {},
  provide([{ contextId: Theme.id, value: "dark" }], () => h(Child)),
);

// 子组件读取
const theme = useContext(Theme);
```

- `createContext` 无响应式；`createReactiveContext` 返回惰性 Proxy，读取字段会自动解包 Signal 并追踪。
- Provider 查找沿 VNode 链和全局栈；`provide` 解决 h() 参数提前求值的时序问题。

## 7. 状态管理

```ts
const state = createTypedStateManager<{ "player.volume": number }>({});

const volume = useReactiveState(state, "player.volume", lifecycle);
onEffect(lifecycle, () => {
  el.value!.textContent = String(volume.value);
});
```

- `useReactiveState` 返回 Signal，配合 `onEffect`/函数子节点使用。
- `useState` 是旧的命令式订阅包装，新代码不推荐。

## 8. 挂载与 SSR

```ts
mount(vnode, document.getElementById("app")!); // 客户端
const html = renderToString(vnode);             // 服务端
hydrate(vnode, container);                      // 客户端水合
getHydrationMismatchCount();                    // 最近一次水合结构不匹配数
```

- 生命周期顺序：`onBeforeMount/onBeforeDestroy` 父先子后；`onMounted/onDestroyed` 子先父后。
- `destroy(vnode)` 清理 DOM 与副作用。

## 9. i18n

```ts
initI18n({ enabled: true, locale: "zh-CN", messages: { "zh-CN": { hello: "你好" } } });
t("hello"); // 在 effect/getter 中会自动响应语言切换
setLocale("en-US");
```

- `t()` 在 effect/函数子节点中读取会追踪 `localeSignal`。
- fallback：当前语言 → fallbackLocale → en-US → key。

## 10. 工具与错误

- `formatTime(seconds)`：秒转 `MM:SS` 或 `HH:MM:SS`。
- `dom.setStyles/toggleClasses/setAttr/batchUpdate/...`：常用 DOM 批量操作。
- `isBrowser/isServer/createSSRConfig`：SSR 环境判断与配置。
- `deepMerge/smartMerge`：配置合并（数组整体替换）。
- `warn/reportError/onFrameworkError`：框架级警告与错误处理。
- `ErrorHandler`：业务错误收集、缓存、上报。
- `clearStyle(el, props?)`：清除内联样式。

## 11. 常见错误写法

- 文本直接写 `props.name` 而不是 `() => props.name`：不会更新。
- 条件用 `cond ? h(A) : h(B)`：只构建一次。
- 列表用 `items.map(...)`：不会增删。
- 用回调 ref / `querySelector`：不受生命周期管理。
- 用 `setTimeout` 同步 DOM：应在 `onEffect` 中做。
- setup 内读 `signal.value` 后赋值给常量：只是快照。
- 未启用编译插件：事件能触发但 DOM 不变。

## 12. 未覆盖

`hydrate` 的完整游标/骨架复用分支、`transformV2` 的事件/ref/指令洞细节、播放器 46 个组件逐个核对。
