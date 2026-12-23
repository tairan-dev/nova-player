# Nova 播放器 MediaCore 与完全插件化设计

> 状态：设计稿（本轮只做设计，不实施）
>
> 日期：2026-11-18
>
> 前置文档：[mediacore-refactor.md](./mediacore-refactor.md)
>
> 关联文档：[plugin-extraction.md](./plugin-extraction.md)

## 1. 结论摘要

本设计把播放器拆成两条清晰的主线：

1. **媒体访问唯一化（MediaCore）**：`<video>` 的创建、命令、事件、快照、帧、音频采集全部收口到 `MediaCore`。`VideoPlayer` 是运行时状态的唯一写入方，UI 与插件只读快照 / 时钟，不再直接写媒体元素。
2. **功能完全插件化（Pluginization）**：核心只保留播放状态机、媒体层、注册表、插槽宿主和基础控制壳。弹幕、字幕、音效、Hi-Res、色彩、互动、片尾等可选能力全部由插件声明并通过插槽注入；插件还能声明快捷键、右键菜单、设置分区、面板和插槽。

两条主线共用三个基础协议：

- **声明式插件清单**：插件的快捷键、菜单、插槽、设置分区、UI 区域贡献都作为普通属性声明，SSR 不执行 `install` 也能读取。
- **统一插槽协议**：`SlotContext + SlotEntry + replace/replacePanel`，内部插件 UI 和外部开发者注入走同一套机制。
- **有序贡献协议**：右键菜单和快捷键面板都由注册表合并、稳定排序、密集渲染，支持指定位置、同位置后移、空位自动补齐。

最终依赖方向固定为：

```text
@themelios/framework
      ↑
@themelios/ui            （通用组件、SvgIcon / LottieIcon、通用样式）
      ↑
nova-video-player          （核心、契约、注册表、插槽宿主、基础控制壳）
      ↑
@themelios/plugins       （可选功能，只依赖公开契约与 @themelios/ui）
      ↑
业务应用
```

核心不得 import 任何插件的具体实现；插件不得 import 播放器内部文件；插件与核心共用的 UI 组件只从 `@themelios/ui` 获取。

---

## 2. 现状与问题

### 2.1 MediaCore 现状

`docs/mediacore-refactor.md` 已盘点过：

- `VideoPlayer.ts` 中 `this.videoEl` 约 88 处，直接承担媒体命令、事件绑定、错误处理、画中画、取帧。
- `PlayerDocker.ts` 仍渲染 `<video>`，并在 `initVideo`、`seekTo`、`applyPlaybackRate`、`togglePip` 等处直接读写媒体元素。
- 快捷键上下文 `HotkeyContext.getVideo()` 直接暴露 `<video>`。
- 插件直接持有视频元素：弹幕时钟、字幕时钟、音频采集、动态背景取帧、片尾末帧、色彩滤镜、流媒体 MSE。

这导致两个问题：

1. 媒体状态存在多个写入方，控制栏、快捷键、插件都可能直接写 `currentTime / volume / playbackRate`。
2. 原生核心无法替换；所有插件都默认“一定有 HTMLVideoElement”。

### 2.2 插件化现状

当前已经具备一部分插件基础设施，但仍是“半插件化”：

- `Plugin.uiContributions` 只支持 `controls.sendbar` / `controls.right` 两个区域，且 `render(host)` 的宿主 props 由核心拼装。
- 插件快捷键、右键菜单仍主要在 `install()` 内命令式注册；插件不能只靠声明完成贡献。
- `SendBar`、`DmSetting`、`SubtitleMenu`、`AudioPanel`、`ColorPanel` 已迁入各自插件包；`FeedbackPanel`、`RowDm`、`SubtitleLayer`、`InteractionLayer`、`InteractiveVideoLayer` 仍作为播放器通用 UI 留在 `packages/player/src/components`。
- `nova-video-player` 只承担核心与插件运行时契约，插件组件从插件包内部引用，不再从核心包 import。
- 右键菜单当前按 `position` 排序，但没有定义“空位补齐 / 同位置后移 / 稳定顺序”的完整语义。
- 音频插件已接管 Hi-Res 按钮、音效面板与设置分区，控制栏只保留通用锚点。

### 2.3 体积基线

当前工程构建产物（未压缩，用于结构性对比，不代表 gzip 体积）：

| 产物 | 字节 |
| --- | ---: |
| `chunks/ui.js` | 1,510,916 |
| `chunks/core.js` | 234,926 |
| `chunks/ui-panels.js` | 83,375 |
| `chunks/icon-animations.js` | 672,489 |
| `index.js` | 63,888 |
| `index.umd.js` | 1,019,321 |

主要问题不是绝对大小，而是**结构**：`ui.js` 同时包含基础控制壳、插件专属组件、通用 UI 组件，且 `@themelios/ui` 被再次打包进 player。插件包又 external 了 `@themelios/ui`，存在两份 UI 运行时并存的风险。

### 2.4 架构约束

- 组件库之外的业务代码不得手写 `lui-*` / `lui` DOM，只能通过 `@themelios/ui` 组件渲染，业务侧只允许 CSS 覆盖。
- 历史 `ui-*` 结构必须继续迁移，不能新增。
- 插件 UI 必须通过插槽或声明式贡献注入，核心不得直接 import 插件组件。
- SSR 与水合首帧必须一致：插件元数据在 Node 端可读，DOM 副作用只在客户端挂载后发生。

---

## 3. 目标架构

```mermaid
flowchart TD
  App[业务应用] --> Docker[PlayerDocker 宿主壳]
  Docker --> Regions[固定区域容器 / Slots]
  Docker --> Context[右键菜单壳]
  Docker --> Panels[面板宿主]

  Core[VideoPlayer 状态机 / 事件总线] --> Media[MediaCore]
  Core --> Reg[贡献注册表]
  Core --> Plugins[PluginManager]

  Reg --> Hotkeys[HotkeyRegistry]
  Reg --> Menus[MenuRegistry]
  Reg --> Settings[SettingRegistry]
  Reg --> UIReg[UiRegistry / SlotRegistry]

  Plugins --> Danmaku[DanmakuPlugin]
  Plugins --> Subtitle[SubtitlePlugin]
  Plugins --> Audio[AudioEffectPlugin]
  Plugins --> Color[ColorPlugin]
  Plugins --> Others[Top / Ending / Interaction / ...]

  Danmaku --> UI[@themelios/ui]
  Subtitle --> UI
  Audio --> UI
  Color --> UI
  Core --> UI
  Regions --> UI
```

### 3.1 分层职责

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| `@themelios/ui` | 通用组件、图标原语、通用样式、SSR 安全 | 播放器业务状态、插件注册 |
| `nova-video-player` 核心 | 播放器状态机、事件总线、MediaCore、注册表、插槽宿主、基础控制壳 | 弹幕/字幕/音效等具体功能实现 |
| `@themelios/plugins` | 可选功能、功能 UI、快捷键/菜单/设置声明、插件样式 | 播放器内部状态写入、核心 DOM 结构 |
| 业务应用 | 组装播放器、注入业务数据、通过 `ui.slots` / `ui.settingSections` 扩展 | 直接操作媒体元素、手写 LUI DOM |

### 3.2 核心最小集

“完全插件化”不等于把播放器拆空。以下能力属于核心最小集：

- `VideoPlayer`：播放状态机、事件总线、状态持久化、对外 API。
- `MediaCore`：媒体元素与媒体语义。
- `PlayerDocker`：稳定 DOM 宿主、区域容器、右键菜单壳、Tooltip 壳、面板宿主。
- `Controls / ProgressBar / LeftControls / RightControls`：基础播放控制壳与布局。
- `SettingMenu / QualityMenu / PlaybackRateMenu / EpisodesMenu / VolumeSlider / VideoInfo / HotkeyPanel`：播放器通用面板。
- 注册表与贡献合并：快捷键、菜单、设置分区、插槽、面板。

以下能力全部迁出核心：

- 弹幕：发送栏、弹幕设置、弹幕图层、弹幕列表、弹幕图标与样式。
- 字幕：字幕菜单、字幕图层（可选）、字幕样式。
- 音效：音效面板、Hi-Res 按钮与解码入口、设置面板音频分区。
- 色彩：色彩面板。
- 反馈：反馈面板（归属 Top 插件）。
- 互动 / 互动视频：图层容器与相关 UI。
- 片尾 / 顶栏：已经是插件，保持。

---

## 4. MediaCore 设计

完整的接口、事件表、行为细节以 [mediacore-refactor.md](./mediacore-refactor.md) 为准。本节只固定与插件化直接相关的边界。

### 4.1 元素所有权

```text
PlayerDocker
  └─ .nova-player-video-wrap       稳定宿主，模板只渲染到这里
       └─ MediaCore.mount(host)    唯一的 <video> 创建点
            ├─ Html5MediaCore      createElement("video") + 事件 + 命令 + 帧 + PiP
            └─ NativeMediaCore     原生画面宿主 / IPC（后续阶段）
```

规则：

- `PlayerDocker` 不再渲染 `<video>`，只渲染稳定宿主容器。
- `<video>` 只允许在 `Html5MediaCore.mount()` 中创建一次。
- `unmount()` 负责解绑事件、暂停、清空 `src`、移除元素。
- 原生实现 `getVideoElement()` 返回 `null`，UI 与插件必须按能力位处理。

### 4.2 状态唯一写入方

```text
MediaCore 原生事件
  → VideoPlayer.handleMediaEvent(snapshot)
  → PlayerStateMap / store / 事件总线
  → UI 状态回显
```

- `VideoPlayer` 是 `currentTime / duration / volume / muted / playbackRate / loop / paused / ended / readyState / error` 的唯一写入方。
- `PlayerDocker`、`Controls`、快捷键、插件都不得直接写媒体元素。
- UI 命令走 `media.*` 或 `player.*`，状态只从 state / snapshot 读取。

### 4.3 插件可用的媒体能力

| 能力 | 插件用法 |
| --- | --- |
| 时钟 | `media.getClock()`，替代 `video.currentTime` / `video.duration` / `video.paused` |
| 快照 | `media.getSnapshot()`，替代回读元素属性 |
| 事件 | `media.subscribe(event => ...)`，由 VideoPlayer 统一转发业务事件 |
| 跳转 | `media.seek(time)` |
| 帧 | `media.drawFrame(...)` / `media.captureFrame()` |
| 滤镜 | `media.setVideoFilter(css)` |
| 画中画 | `media.requestPictureInPicture()` / `exitPictureInPicture()` |
| HTML5 逃生口 | `media.getVideoElement()`，必须先检查 `capabilities.hasElement` |

### 4.4 插件迁移映射

| 插件 | 迁移目标 |
| --- | --- |
| `DanmakuPlugin` | 时钟、seek、播放状态全部走 MediaCore；图层尺寸从稳定宿主读取 |
| `SubtitlePlugin` | 字幕时间走 `getClock()`；AI 字幕音频采集保留 `getVideoElement()`，以 `audioTap` 门控 |
| `ColorPlugin` | `video.style.filter` → `media.setVideoFilter()` |
| `DynamicBgPlugin` | `drawImage(video)` → `media.drawFrame()`；父容器改为 MOUNTED 的稳定宿主 |
| `EndingPlugin` / `interactive-video` | 末帧 → `drawFrame()` / `captureFrame()` |
| `AudioEffectPlugin` | `createMediaElementSource` 保留 `getVideoElement()`，以 `audioTap` 门控 |
| `Dash / Hls / Flv` | 以 `capabilities.mse` 门控；流媒体中间件改为接受 `MediaCore` |

### 4.5 MOUNTED 契约

第一阶段保持兼容：

```ts
interface MountedPayload {
  container: HTMLElement;
  sendingArea: HTMLElement | null;
  media: MediaCore;
  /** HTML5 模式为元素；native 阶段为 null */
  video: HTMLVideoElement | null;
}
```

- 第一阶段 `video` 仍非空，避免插件连锁改动。
- 原生阶段把 `video` 改为可空，并在类型上强制插件使用 `media`。
- `PlayerPort` 增加 `getMediaCore()` / `isMediaReady()`，`getVideoElement()` 标记 deprecated。
- `HotkeyContext.getVideo()` 改为 `isMediaReady()`；插件快捷键通过 `PluginActionContext.media` 访问媒体。

### 4.6 MediaCore 验收

- `VideoPlayer.ts` 中 `this.videoEl` 清零。
- `PlayerDocker.ts` 中媒体写操作清零（`media.mount` 宿主与表现层除外）。
- `<video>` 创建点只剩 `Html5MediaCore.mount()`。
- 插件包 typecheck / build 通过。
- `getVideoElement()` 调用点与白名单一致。
- SSR 只输出空媒体宿主，水合无 mismatch。

---

## 5. 插件协议 v2

### 5.1 从命令式到声明式

当前插件在 `install()` 内调用 `registerHotkey` / `registerMenuItem` / `registerPanel`。这带来三个问题：

- SSR 不执行 `install`，快捷键面板和菜单拿不到插件贡献。
- 卸载时依赖插件自己记得清理。
- 贡献无法在安装前做冲突检测、排序和分组。

目标是在保留命令式 API 的同时，增加**声明式注解**（使用对象字面量，不引入 TS 装饰器与元数据依赖）：

```ts
export interface PluginActionContext {
  player: PlayerPort;
  state: TypedStateManager<PlayerStateMap>;
  media: MediaCore;
  plugin: Plugin;
}

export interface HotkeyBinding {
  /** 使用 KeyboardEvent.code，避免键盘布局差异 */
  code: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  meta?: boolean;
}

export interface PluginHotkeyDefinition {
  id: string;
  nameKey: string;
  descKey: string;
  binding: HotkeyBinding | readonly HotkeyBinding[];
  priority?: number;
  when?: () => boolean;
  allowRepeat?: boolean;
  preventDefault?: boolean;
  action: (ctx: PluginActionContext) => void;
}

export interface PluginMenuDefinition {
  id: string;
  /** 语义位置权重，不是行号；见 5.5 */
  position: number;
  /** 同 position 内的稳定顺序，默认按插件注册顺序 */
  order?: number;
  label?: string;
  labelKey?: string;
  /** 是否在菜单项前插入分隔线 */
  separatorBefore?: boolean;
  visible?: (ctx: PluginActionContext) => boolean;
  onSelect: (ctx: PluginActionContext) => void;
}

export interface PluginSlotItem {
  /**
   * 插件内唯一 id，类型即现有 `PluginSlotId`（`plugin.<name>.<purpose>`）。
   *
   * 这个 id 同时是开发者覆盖插件默认内容的“插件插槽 id”：
   * 开发者在 `ui.slots` 里写 `slot: "plugin.danmaku.sendbar"` 时，
   * 核心不再渲染本项的 `content`，改为渲染开发者内容。
   */
  id: PluginSlotId;

  /**
   * 挂载位置：
   * - 内置区域：`controls.sendbar` / `video.overlay` / `controls.left.end` 等；
   * - 其它插件 slot id：用于插件间组合；
   * - 控制栏替换时仅作语义标注，真实位置由 `replace` 决定。
   */
  slot: SlotId;

  /** 同一区域内的排序权重，小的在前 */
  order?: number;

  /**
   * 控制栏原生控件替换，语义与 `ui.slots` 完全一致：
   * - `replacePanel: "custom"`：整个按钮（含面板）由 `content` 接管；
   * - `replacePanel: "native"`：只替换图标 / 结果区，原生按钮与面板保留。
   */
  replace?: NativeControlKey;
  replacePanel?: "native" | "custom";

  /**
   * 插件默认内容。开发者用 `slot: id` 命中本项时，本内容不渲染。
   * 允许为空：只注册一个可由开发者填充的扩展位。
   */
  content?: SlotEntryContent | ((ctx: SlotContext) => SlotEntryContent | null);
}

export interface PlayerPlugin extends Plugin {
  /** 插件面板 / 设置分区里显示的名称 */
  readonly displayNameKey?: string;
  readonly hotkeys?: readonly PluginHotkeyDefinition[];
  readonly menuItems?: readonly PluginMenuDefinition[];
  /**
   * 插件全部 UI 插槽，只用一个数组：
   * - 顶部挂载点（SendBar / DanmakuLayer）各占一项；
   * - 控制栏按钮 / 图标 / 面板替换也在这里声明；
   * - 不再区分 uiContributions 与 slotDefinitions。
   *
   * 没有控制栏 UI 或没有插槽的插件可以不声明该字段。
   */
  readonly slots?: readonly PluginSlotItem[];
  readonly settingSections?: readonly PluginSettingSection[];
}
```

插件写法：

```ts
export function DanmakuPlugin(config: DanmakuPluginConfig = {}): PlayerPlugin {
  let player: VideoPlayer | null = null;

  return {
    name: "danmaku",
    displayNameKey: "player.plugin.danmaku",

    hotkeys: [
      {
        id: "danmaku.toggle",
        nameKey: "player.hotkey.danmaku.toggle.name",
        descKey: "player.hotkey.danmaku.toggle.desc",
        binding: { code: "KeyD" },
        action: ({ player }) => player.toggleDanmaku?.(),
      },
      {
        id: "danmaku.send",
        nameKey: "player.hotkey.danmaku.send.name",
        descKey: "player.hotkey.danmaku.send.desc",
        binding: { code: "Enter" },
        action: ({ player }) => player.focusDanmakuInput?.(),
      },
    ],

    menuItems: [
      {
        id: "danmaku.settings",
        position: MENU_POSITION.KEYBOARD,
        order: 1,
        labelKey: "player.ui.danmaku.settings",
        onSelect: ({ player }) => player.openPanel?.("danmaku"),
      },
    ],

    // 只声明两个真正的挂载点：
    // 发送栏内部包含 DmSetting、颜色、模式等全部弹幕设置，不再拆成设置分区；
    // 弹幕图层内部包含渲染引擎 / 列表入口，不再拆成额外 slot。
    slots: [
      {
        id: "plugin.danmaku.sendbar",
        slot: "controls.sendbar",
        content: (ctx) => h(SendBar, { player: ctx.player }),
      },
      {
        id: "plugin.danmaku.layer",
        slot: "video.overlay",
        order: 20,
        content: (ctx) => h(DanmakuLayer, { player: ctx.player }),
      },
    ],

    install(nextPlayer) {
      player = nextPlayer;
      // 只保留必须的命令式初始化：数据、引擎、事件订阅、面板挂载
    },

    uninstall() {
      player = null;
    },
  };
}
```

控制栏替换示例（音频插件不需要自己的常规 slot，只在需要时替换原生钮）：

```ts
slots: [
  {
    id: "plugin.audioEffect.hires",
    slot: "controls.right.start",
    // 与 watchlater 的 replace 写法一致：
    // native = 替换图标 / 结果区，保留原生按钮与面板；
    // custom = 整个按钮由插件接管。
    replace: "flac",
    replacePanel: "native",
    content: () => h(HiResIcon),
  },
],
```

说明：

- `slots`、`settingSections`、`hotkeys`、`menuItems` 都是可选的。没有控制栏 UI 的插件只声明自己需要的能力，不强行塞空数组。
- 弹幕设置不是独立 slot，也不是设置分区，它是 SendBar 的内部结构；`DmSetting` 由 SendBar 自己 import。
- 弹幕图层同理，只把整个图层作为一个 slot 内容传入，内部渲染引擎由插件自己管理。

### 5.2 静态贡献与运行时贡献

为了同时满足 SSR 和运行时装卸，贡献分为两层：

| 类型 | 来源 | 读取时机 | 典型用途 |
| --- | --- | --- | --- |
| 内置贡献 | 核心自身注册的菜单 / 快捷键 / 设置分区 | 始终 | 原生控件与核心面板 |
| 插件静态贡献 | 插件普通属性（`hotkeys` / `menuItems` / `slots` / `settingSections`） | SSR / 首帧 / 安装前均可读 | 快捷键、菜单、插槽、设置分区 |
| 开发者配置 | 构造参数 `ui.slots` / `ui.settingSections` | 创建播放器时 | 覆盖插件 UI、追加业务插槽 |
| 运行时贡献 | `registerHotkey` / `registerMenuItem` / `defineSlot` / `registerPanel` | 仅客户端 | 动态菜单、动态插槽、懒挂载面板 |

有效贡献 = 内置贡献 + 插件静态贡献 + 开发者配置 + 运行时贡献，按 id 去重：

- 同一 `id` 的运行时贡献覆盖静态贡献。
- 插件卸载时移除该插件的静态与运行时贡献。
- SSR 执行同一合并函数，不执行 `install`。

`PluginManager.install()` 只负责：

1. 校验插件名与依赖。
2. 调用 `plugin.install(player)`。
3. 对 `isStreamPlugin` 自动注册流媒体中间件。
4. 记录插件实例，失败时回滚。

静态贡献不放进 `install()`，因此服务端渲染、首帧、卸载重装都不会出现“面板先空后填”的闪烁。

### 5.3 所有权与清理

- 所有贡献必须带 `plugin` 来源。声明式贡献由播放器自动补齐 `plugin: plugin.name`，插件无需手写。
- 所有 id 建议使用 `plugin.<name>.<id>` 命名；核心检测重复 id 并告警。
- 卸载顺序：
  1. `plugin.uninstall(player)`（插件自己的 DOM / 响应式根 / 音频节点清理）。
  2. 移除运行时贡献与静态贡献。
  3. 移除插件注入的样式。
  4. 更新插件标志与 UI 信号。
- 重装同一插件必须幂等：先完整卸载旧实例，再注册新实例。

### 5.4 快捷键注解与面板

`HotkeyRegistry` 扩展为：

```ts
export interface HotkeyGroup {
  id: string;
  labelKey?: string;
  items: HotkeyConfig[];
}

export interface HotkeyRegistry {
  list(): HotkeyConfig[];
  listGroups(): HotkeyGroup[];
  register(registration: HotkeyRegistration): () => void;
  removeByPlugin(plugin: string): void;
  subscribe(listener: () => void): () => void;
}
```

排序规则：

1. `priority > 0` 的插件项优先。
2. 内置快捷键居中。
3. `priority <= 0` 的插件项在后。
4. 同优先级内按注册顺序稳定排列。

面板规则：

- 快捷键面板不再硬编码列表，只消费 `listGroups()`。
- 分组顺序与匹配顺序一致：优先插件组 → 内置组 → 普通插件组。
- 插件组标题使用 `plugin.displayNameKey`，条目使用 `nameKey / descKey`。
- 插件快捷键默认不允许覆盖内置键：如果 `binding` 与内置项冲突，注册被拒绝并告警；确实要覆盖时显式声明 `priority > 0` 与 `override: "builtin.id"`。
- `keyMatcher` 保留给内置项和高级插件；声明式插件优先使用 `binding`，由核心生成匹配器，便于冲突检测和面板展示。

### 5.5 右键菜单位置语义

`position` 是**语义权重**，不是行号。渲染时执行“稳定排序 + 密集压缩”：

```ts
function buildMenuItems(entries: MenuEntry[]): MenuRow[] {
  const visible = entries.filter((entry) => entry.visible?.() !== false);

  const sorted = [...visible].sort(
    (a, b) =>
      a.position - b.position ||
      (a.order ?? 0) - (b.order ?? 0) ||
      a.sequence - b.sequence,
  );

  // 密集压缩：空位自动补齐，不渲染占位行
  return sorted.map((entry, index) => ({
    ...entry,
    row: index + 1,
  }));
}
```

规则：

- **指定位置太后，前面自动补齐**：插件设 `position: 1000` 时，它只会排在所有更小位置之后；中间的空白权重不会生成空行，渲染结果始终是连续的 `1..N`。
- **两个条目指定同一位置**：按 `order` 排序；`order` 相同再按注册顺序稳定后移，后面的条目排在前面的条目之后，不会重叠。
- **内置项不写死数组顺序**：内置项也作为带 `position / order` 的贡献进入同一合并管线。
- **显隐过滤在排序前完成**：`visible() === false` 的项不占行，不会留下空位。
- **卸载后重排**：插件卸载后下一次渲染自动密集压缩，不保留空洞。

内置锚点：

```ts
export const MENU_POSITION = {
  COPY_LINK: 10,
  APPEARANCE: 20,   // 色彩等外观项
  KEYBOARD: 30,
  AUDIO: 35,        // 音效 / Hi-Res 等音频项
  VERSION: 40,
  STATISTICS: 50,
  PLUGIN_BASE: 100, // 普通插件项起点
} as const;
```

插件可以使用数字，也可以使用锚点常量。新增内置项时保留锚点之间的空隙，避免破坏已有插件顺序。

### 5.6 插槽注入

#### 5.6.1 只保留一个 `slots` 数组

插件侧不再区分 `uiContributions` 和 `slotDefinitions`，统一为 `slots`：

```ts
interface PluginSlotItem {
  id: PluginSlotId;
  slot: SlotId;
  order?: number;
  replace?: NativeControlKey;
  replacePanel?: "native" | "custom";
  content?: SlotEntryContent | ((ctx: SlotContext) => SlotEntryContent | null);
}
```

它同时覆盖三种场景：

| 场景 | 写法 | 示例 |
| --- | --- | --- |
| 顶部挂载点 | `slot` 指向区域 | SendBar → `controls.sendbar`；弹幕图层 → `video.overlay` |
| 控制栏替换 | `replace + replacePanel` | Hi-Res 图标 → `replace: "flac", replacePanel: "native"` |
| 插件扩展位 | `id` 为唯一插件 slot | `plugin.danmaku.extra`，默认 `content` 可为空 |

实现保留旧版 `uiContributions` 的读取作为过渡兼容（标注 `@deprecated`），
内置插件已全部迁移到 `slots`；新插件不应再使用 `uiContributions`。

内部结构不再拆成插槽：

- `DmSetting`、弹幕颜色 / 模式 / 字号等设置全部在 `SendBar` 内部，不单独声明 slot。
- 弹幕列表入口、弹幕提示等也由 `DanmakuLayer` / `DanmakuPlugin` 内部管理。
- 音频面板内部的预设页 / 均衡器页、字幕菜单内部的语言 / 样式页同理，不拆成独立 slot。

类型上无需新增区域 id：现有 `SlotId = RegionSlotId | PluginSlotId` 已覆盖“区域挂载”和“开发者按插件 id 覆盖”两种目标；控制栏整钮 / 图标替换仍使用现有 `NativeControlKey`（`replace + replacePanel`）。`PluginSlotItem.id` 直接复用 `PluginSlotId`。旧的 `PluginSlotDefinition`（`region + content`）由 `PluginSlotItem`（`slot + content`）取代；运行时 `defineSlot` 仅作为动态注册入口保留，参数类型与 `PluginSlotItem` 对齐。

#### 5.6.2 控制栏统一替换

控制栏替换与 watchlater-pip 现在使用的 `ui.slots` 完全同语义：

```ts
// 开发者现有写法：替换图标 / 结果区，保留原生按钮与面板
{
  id: "wl-subtitle-icon",
  slot: "controls.right.start",
  replace: "subtitle",
  replacePanel: "native",
  content: () => h(CustomSubtitleIcon),
}

// 插件写法：整钮接管（含插件自己的面板）
{
  id: "plugin.audioEffect.hires",
  slot: "controls.right.start",
  replace: "flac",
  replacePanel: "custom",
  content: (ctx) => h(HiResButton, { player: ctx.player }),
}
```

语义：

- `replacePanel: "native"`：原生按钮壳、面板、事件保留，只替换图标 / 结果区。适合“换图标但保留原面板”。它不进入整钮替换表，而是由当前按钮组件内部的 `createReplaceResolver` 读取；插件自定义按钮内部同样调用该解析器，因此开发者的 native 替换仍然生效。
- `replacePanel: "custom"`：原生按钮整体不渲染，由插槽内容接管按钮与面板。适合“插件完全拥有这个控件”。
- `slot` 在替换模式下只作语义标注；真实位置由 `replace` 对应的原生控件顺序决定。
- 整钮替换优先级：开发者 `custom` 条目 > 插件 `custom` 条目 > 核心原生按钮。
- 图标 / 结果区替换优先级：开发者 `native` 条目 > 插件 `native` 条目 > 核心默认图标。
- 替换项也参与同一套有效插槽合并，插件与开发者不需要两套 API；`createReplaceResolver` 必须从“有效插槽”读取，而不是只读 `player.props.ui.slots`。

#### 5.6.3 插件默认内容与开发者覆盖

每个 `PluginSlotItem.id` 同时是一个“插件插槽 id”。开发者可以这样覆盖插件默认 UI：

```ts
// 插件
slots: [{
  id: "plugin.danmaku.sendbar",
  slot: "controls.sendbar",
  content: (ctx) => h(SendBar, { player: ctx.player }),
}]

// 开发者
ui: {
  slots: [{
    id: "app.dm-sendbar",
    slot: "plugin.danmaku.sendbar",
    content: (ctx) => h(AppDanmakuSendBar, { player: ctx.player }),
  }],
}
```

解析规则：

1. 先收集插件 `slots` 项。
2. 再按 `slot` 把开发者条目分组。
3. 如果某个开发者条目的 `slot === pluginItem.id`，则该插件项的默认 `content` **不渲染**，改为渲染开发者内容；插件项的 `order / replace / replacePanel` 等位置信息保留。
4. 一个插件项被多个开发者条目命中时，按开发者条目的 `order` 顺序渲染，仍然只有一个宿主位置。
5. 开发者条目没有命中任何插件 slot 时，按普通区域插槽处理（追加到区域）。
6. 插件未安装时，指向其 slot id 的开发者条目没有宿主，直接忽略，不报错。

伪代码：

```ts
function resolvePluginSlotItems(
  pluginItems: readonly PluginSlotItem[],
  developerEntries: readonly SlotEntry[],
): Array<PluginSlotItem | SlotEntry> {
  const overridesBySlot = groupBy(
    developerEntries.filter((entry) => !entry.replace),
    (entry) => entry.slot,
  );

  return pluginItems.flatMap((item) => {
    const overrides = overridesBySlot.get(item.id);
    if (overrides && overrides.length > 0) {
      // 只替换内容，位置 / 替换模式沿用插件项
      return overrides.map((entry) => ({ ...entry, placement: item }));
    }
    return [item];
  });
}
```

这个规则直接满足：

- 插件先加载、开发者插槽后挂载；
- 核心在插件加载后检查是否存在指向插件 slot 的开发者条目；
- 有则跳过插件默认内容，直接渲染开发者内容；
- 没有则渲染插件默认内容。

#### 5.6.4 目标插槽与锚点

| 目标 | 类型 | 宿主 | 核心默认 | 贡献方 |
| --- | --- | --- | --- | --- |
| `controls.sendbar` | 区域插槽 | `PlayerDocker` 发送区 | 无 | `DanmakuPlugin` |
| `video.overlay` | 区域插槽 | 视频区域 | 无 | 弹幕 / 字幕 / 互动等 |
| `controls.left.end` | 区域插槽 | `LeftControls` | 无 | 开发者 / 插件 |
| `controls.right.start` | 区域插槽 | `RightControls` | 无 | 开发者 / 插件 |
| `controls.right.end` | 区域插槽 | `RightControls` | 无 | 开发者 / 插件 |
| `subtitle` | 控制栏锚点 | `RightControls` | 原生字幕菜单 | `SubtitlePlugin` 或开发者替换 |
| `flac` | 控制栏锚点 | `RightControls` | 原生 Hi-Res 按钮 | `AudioEffectPlugin` 或开发者替换 |
| `volume` | 控制栏锚点 | `RightControls` | 原生音量组件 | 开发者替换 |
| `panel` / `settings` | 插件内部 | 插件组件 | 插件自己 | 不进入区域插槽 |

#### 5.6.5 命令式挂载仍然保留

不是所有 UI 都必须走声明式插槽。规则是：

- **控制栏**：必须通过 `slots`（区域插槽或 `replace`）接入，保证顺序、显隐、替换和卸载可控。
- **控制栏之外**：允许命令式挂载。例如弹幕图层可以像现在一样由 `DanmakuPlugin.install()` 在视频容器内 `mount()`，也可以改为 `slots` 项。两种方式二选一，不能同时挂载同一份 UI。
- 命令式挂载的节点/实例必须在 `uninstall()` 中清理；声明式插槽由核心统一清理。

### 5.7 开发者注入与现有用法兼容

开发者与插件共用同一套 `ui.slots`，现有业务写法不需要改写：

```ts
new VideoPlayer({
  ui: {
    slots: [
      {
        id: "app.volume",
        replace: "volume",
        replacePanel: "native",
        content: (ctx) => h(CustomVolume, { player: ctx.player }),
      },
      {
        id: "app.overlay",
        slot: "video.overlay",
        order: 10,
        content: (ctx) => h(AppOverlay, { player: ctx.player }),
      },
      {
        id: "app.dm-sendbar",
        slot: "plugin.danmaku.sendbar",
        content: (ctx) => h(AppDanmakuSendBar, { player: ctx.player }),
      },
    ],
    settingSections: [
      {
        id: "app.section",
        order: 100,
        height: 56,
        render: () => h(AppSettingSection),
      },
    ],
  },
});
```

兼容规则：

- `SlotEntry` 的 `id / slot / order / replace / replacePanel / content` 不变，watchlater-pip 的 `buildWatchlaterSlots()` 原样可用。
- `replace` 的优先级：开发者条目 > 插件条目 > 核心原生控件。开发者始终可以覆盖插件的控制栏按钮 / 图标。
- 开发者条目 `slot: "plugin.xxx.yyy"` 只覆盖该插件项的默认内容，不改变插件项的位置和替换模式。
- `ui.settingSections` 与插件分区进入同一个 `SettingRegistry`，按 `order` 排序，高度参与第二页高度计算。
- 插件运行期装卸后，核心重新计算有效插槽并重挂；开发者插槽在插件加载后自动生效，不需要重新创建播放器。
- 开发者注入的内容同样受生命周期管理：VNode 由播放器 mount/destroy，`SlotMount` 返回的清理函数由播放器调用。

#### 5.7.1 watchlater-pip 现有插槽兼容矩阵

`buildWatchlaterSlots()` 的 8 个条目不改写，迁移后的行为：

| 现有条目 | 现有写法 | 迁移后行为 |
| --- | --- | --- |
| `wl-stage-prev` / `wl-stage-next` | `slot: "video.overlay"` | 继续追加到视频区 |
| `wl-dm-switch` | `slot: "controls.left.end"` | 继续追加到左侧控制栏末尾 |
| `wl-top-right` | `slot: "top.end"` | 继续追加到顶栏末尾 |
| `miniPlaySlot` | `slot: "video.overlay"` | 继续追加；插件图层顺序由 `order` 决定 |
| `miniVolumeSlot` | `slot: "video.overlay"` | 继续追加 |
| `subtitleIconSlotV2` | `replace: "subtitle", replacePanel: "native"` | 开发者替换优先，字幕插件的默认图标被替换，原生按钮 / 面板保留 |
| `volumeIconSlot` | `replace: "volume", replacePanel: "native"` | 继续替换原生音量图标 |

关键点：

- 开发者 `replace` 条目的优先级高于插件 `slots` 中的同 key 替换项。
- 插件默认内容被开发者覆盖时，插件项的位置与 `replace` 模式不变，只有内容被替换。
- 插件未安装时，开发者指向插件 slot id 的条目被忽略，不影响其它插槽。

---

## 6. 设置面板第二页与音频插件

### 6.1 现有机制

`SettingMenu` 已经通过 `getPluginSettingSections()` 读取插件分区，并按 `height` 扩展第二页高度。问题是分区仍由插件扫描得到，开发者无法注入，且音频插件只注册了响度一个分区。

### 6.2 目标机制

新增 `SettingRegistry`：

```ts
export interface SettingRegistry {
  list(): PluginSettingSection[];
  register(section: PluginSettingSection, plugin?: string): () => void;
  removeByPlugin(plugin: string): void;
  subscribe(listener: () => void): () => void;
}
```

- 插件静态 `settingSections` 直接进入有效列表（SSR 可读）。
- 运行时 `player.registerSettingSection()` 进入动态列表。
- `ui.settingSections` 作为开发者来源进入同一列表。
- `SettingMenu` 只负责排序、渲染、高度计算，不持有任何音频业务状态。

### 6.3 音频插件需要注册的分区

| 分区 id | 内容 | 来源 | 顺序 / 高度 |
| --- | --- | --- | --- |
| `audioEffect.loudness` | 音量均衡（关闭 / 标准 / 高动态） | 已存在，保留 | `order: 10`，`height: 56` |
| `audioEffect.hires` | Hi-Res 解码开关 / 可用状态 | 从控制栏 Hi-Res 按钮抽出 | `order: 20`，`height: 56` |
| `audioEffect.entry` | 音效调节入口 / 当前预设 / 重置 | 从右键菜单与音效面板抽出 | `order: 30`，`height: 56` |

约束：

- 每个分区自己读取插件状态、自己调用插件 API，核心只给 `PlayerPort`。
- 分区文案、控件、状态全部由音频插件持有；核心不出现 `loudness / hires / preset` 等业务字段。
- 新增分区只增加 `height`，第二页高度由现有 `morePageHeight` 逻辑自动联动。

---

## 7. 功能抽离清单

### 7.1 弹幕插件

从核心迁出：

| 当前文件 | 目标 | 说明 |
| --- | --- | --- |
| `components/SendBar.ts` | `plugins/src/danmaku/SendBar.ts` | 发送栏组件，插件在 `controls.sendbar` 渲染 |
| `components/DmSetting.ts` | `plugins/src/danmaku/DmSetting.ts` | 弹幕设置，SendBar 内部使用 |
| `components/RowDm.ts` | `plugins/src/danmaku/ui/DanmakuLayer.ts` | 弹幕图层容器，插件在 `video.overlay` 渲染 |
| `styles/sendbar.scss` | `plugins/src/danmaku/sendbar.scss` | 随插件样式注入 |
| `styles/dmsetting.scss` | `plugins/src/danmaku/dmsetting.scss` | 随插件样式注入 |
| `icons.ts` 中弹幕图标 | `plugins/src/danmaku/icons.ts` | 弹幕设置、发送栏图标 |
| `types/danmaku.ts` 中 UI 专用类型 | 保留协议类型在核心；UI 类型随组件迁出 | 外部数据契约不变 |

结果：

- 核心不再 import `SendBar / DmSetting / RowDm`。
- `PlayerDocker` 只保留发送区容器与插槽渲染，宿主 props 以本地结构传递，不再依赖核心 `SendBarProps`。
- 弹幕快捷键、右键菜单、发送栏、图层、列表面板全部由 `DanmakuPlugin` 声明与实现。
- 外部数据注入 API（`loadDanmaku / addDanmaku / ...`）保持不变。

### 7.2 字幕插件

迁出：

| 当前文件 | 目标 | 说明 |
| --- | --- | --- |
| `components/SubtitleMenu.ts` | `plugins/src/subtitle/SubtitleMenu.ts` | 控制栏字幕菜单 |
| `styles/subtitlemenu.scss` | `plugins/src/subtitle/subtitlemenu.scss` | 随插件样式注入 |
| `components/SubtitleLayer.ts` | `plugins/src/subtitle/ui/SubtitleLayer.ts` | 字幕图层，插件在 `video.overlay` 渲染 |
| `styles/subtitlelayer.scss` | `plugins/src/subtitle/ui/subtitlelayer.scss` | 随插件样式注入 |

结果：

- `RightControls` 不再 import `SubtitleMenu`；字幕插件通过 `slots` 声明 `replace: "subtitle"`（默认 `replacePanel: "custom"`）接管字幕按钮与面板。
- 字幕菜单内部仍使用核心导出的 `createReplaceResolver`，因此 watchlater 的 `replace: "subtitle", replacePanel: "native"` 图标替换继续有效。
- 未装字幕插件时，字幕按钮与字幕层完全不渲染，核心不再保留 fallback。
- 字幕图层作为 `video.overlay` 的一个 `slots` 项传入；菜单内部的语言 / 样式页不单独占 slot。

### 7.3 音效 / Hi-Res 插件

迁出：

| 当前文件 | 目标 | 说明 |
| --- | --- | --- |
| `components/AudioPanel.ts` | `plugins/src/audioeffect/AudioPanel.ts` | 预设 + 均衡器两页 |
| `styles/audio-panel.scss` | `plugins/src/audioeffect/audio-panel.scss` | 随插件样式注入 |
| `components/icons.ts` 中 `HiRes` | `plugins/src/audioeffect/icons.ts` | Hi-Res 图标 |
| `RightControls` 中 Hi-Res 按钮渲染 | `plugins/src/audioeffect/HiResButton.ts` + `AudioEffectPlugin.slots` | `replace: "flac"`，`replacePanel: "custom"` 整钮接管 |
| 第二页音频分区 | `AudioEffectPlugin.settingSections` | 见第 6 节 |

结果：

- `PlayerDocker` / `RightControls` 不再 import `AudioPanel`、`loadAudioPanel`、`HiRes`。
- `nova-video-player` 删除 `loadAudioPanel` / `AudioPanel` 导出；音频插件直接 `import()` 自己的面板。
- Hi-Res 能力检测、按钮显隐、开关状态、解码链路全部归音频插件。
- 播放器核心仍提供 `hiResChange` 等通用事件 / 状态接口，但不持有按钮与面板实现。

### 7.4 色彩 / 反馈插件

| 当前文件 | 目标 |
| --- | --- |
| `components/ColorPanel.ts` + `styles/colorpanel.scss` | `plugins/src/color/ColorPanel.ts` + `colorpanel.scss` |
| `components/FeedbackPanel.ts` + `styles/feedbackpanel.scss` | `plugins/src/top/ui/FeedbackPanel.ts` |
| `loadColorPanel` 核心导出 | 已删除，色彩插件直接引用自己的面板 |

`ColorPlugin` / `TopPlugin` 已经注册面板与菜单，只需把组件和样式搬入插件包。

### 7.5 互动 / 互动视频

| 当前文件 | 目标 |
| --- | --- |
| `components/InteractionLayer.ts` + 样式 | `plugins/src/interaction/ui/*`，通过 `video.overlay.interaction` 注入 |
| `components/InteractiveVideoLayer.ts` + 样式 | `plugins/src/interactive-video/ui/*`，通过 `video.overlay.interactive-video` 注入 |

第一阶段可保留核心容器以降低迁移风险；第二阶段改为插件插槽内容。

### 7.6 右键菜单

- `Context.ts` 保留为**菜单壳**：定位、显隐、点击外部关闭、动作分发。
- 内置项改为 `MENU_POSITION` 锚点贡献，不再写死数组。
- 插件项通过 `menuItems` 声明；运行时 `registerMenuItem` 继续支持。
- 音频、色彩等插件菜单项从 `install()` 中迁移到声明式 `menuItems`。
- 菜单面板读取 `listMenus()`，执行 5.5 的稳定排序与密集压缩。
- 可选增加 `separatorBefore`，用于插件功能组之间的视觉分隔。

### 7.7 控制栏图标与模板

- 通用图标原语（`SvgIcon` / `LottieIcon`）已经在 `@themelios/ui`。
- 基础播放控制图标（播放、暂停、上一个、下一个、音量、全屏等）留在核心 `icons.ts`，因为它们属于核心最小集。
- 功能图标随功能插件迁出：
  - 弹幕图标 → `DanmakuPlugin`
  - 字幕图标 / 字幕菜单模板 → `SubtitlePlugin`
  - Hi-Res 图标 → `AudioEffectPlugin`
  - 色彩、反馈、互动图标 → 对应插件
- 插件 UI 只能使用 `@themelios/ui` 组件与本地图标，不得手写 `lui-*` / `ui-*` DOM。

---

## 8. 构建与体积策略

### 8.1 外部化 `@themelios/ui`

工程构建（非 CDN）把 `@themelios/ui` 加入 external：

```ts
// packages/player/vite.config.ts
external: ["lottie-web", frameworkExternal, uiExternal]
```

- 播放器、插件、业务应用共享同一份 `@themelios/ui` 运行时。
- 消除 `ui → core → ui` 循环 chunk。
- 消除 player 与 plugins 各自打包一份 UI 组件的风险。
- CDN 构建仍保持自包含，不改变现有 UMD 使用方式。

CSS 策略二选一，推荐显式依赖：

1. 业务应用同时引入 `@themelios/ui/style.css` 与 `nova-video-player/style.css`；
2. 或 `nova-video-player/style.css` 通过构建脚本聚合 UI 样式。

无论哪种，`nova-video-player/style.css` 不再包含插件专属样式。

### 8.2 分包规则

迁移后 `manualChunks` 只保留核心边界：

- `core`：`src/player`、`src/store`、`src/core`、MediaCore。
- `ui`：基础控制壳与核心面板。
- `ui-panels`：仍留在核心的懒加载面板（`VideoInfo`、`HotkeyPanel` 等）。
- 插件组件与样式不再进入 player 构建；由 `@themelios/plugins` 自己的入口与动态 import 分包。

目标预算：

- `chunks/ui.js` 不包含任何插件功能 token（`SendBar`、`DmSetting`、`SubtitleMenu`、`AudioPanel`、`ColorPanel`、`FeedbackPanel`、`flac` 等）。
- `chunks/ui.js` 相比基线下降 ≥ 40%，`ui-panels.js` 下降 ≥ 50%。
- `chunks/core.js` 不增加插件依赖。
- 插件专属代码只出现在对应插件 chunk，未装插件时不加载。

### 8.3 循环依赖与公共组件

- `@themelios/ui` 只依赖 `@themelios/framework`，不依赖 player。
- player 和 plugins 都依赖 `@themelios/ui`，方向单向。
- 插件不再从 `nova-video-player` import 通用 UI 组件；统一从 `@themelios/ui` import。
- `nova-video-player` 删除通用 UI 组件的再导出（或保留一个版本的告警 shim，但不参与运行时打包）。

---

## 9. 迁移阶段

### 阶段 0：公共组件前置（已完成）

- `SvgIcon` / `LottieIcon` 迁入 `@themelios/ui`。
- 图标、Lottie 样式迁入组件库。
- player / plugins / watchlater / demo 全部改为组件导入。
- `common-svg-icon` 的 TS/TSX 手写结构清零，保留兼容 class 供业务 CSS 覆盖。

### 阶段 1：MediaCore A / B

- 新增 `MediaCore` / `Html5MediaCore`。
- `PlayerDocker` 改为空媒体宿主，`MediaCore.mount()` 创建 `<video>`。
- `VideoPlayer` 接管媒体事件与状态写入。
- `PlayerDocker` 控制栏与快捷键去直连。
- `VideoInfo` 不再 DOM 查询。
- 验收：媒体写操作清零、SSR 水合一致、构建通过。

### 阶段 2：插件协议 v2

- 扩展 `Plugin` / `PlayerPlugin` 声明字段。
- 有效贡献 = 内置 + 静态 + 运行时，按 id 去重。
- `HotkeyRegistry` 支持分组、冲突检测、声明式 `binding`。
- `UiRegistry` 菜单排序改为稳定排序 + 密集压缩。
- 新增 `SettingRegistry`。
- 插件 `install()` 中的静态注册逐步迁移到声明字段。
- 验收：SSR 可读插件快捷键 / 菜单 / 分区；卸载无残留。

### 阶段 3：插槽统一

- 删除 `uiContributions` / `slotDefinitions`，插件统一使用一个 `slots` 数组。
- 插件 `slots` 项支持区域挂载、控制栏 `replace` 替换、唯一插件 slot id。
- `ui.slots` 条目指向插件 slot id 时，抑制插件默认内容并渲染开发者内容。
- 控制栏替换解析器同时读取开发者与插件的有效替换项，开发者优先。
- 增加 `controls.sendbar`、`video.overlay.*` 等区域；`subtitle` / `flac` / `volume` 等仍走控制栏锚点。
- `ui.slots` / `ui.settingSections` 支持开发者注入。
- 插件 UI 从 `render(host)` 改为 `content(ctx)`。
- 验收：watchlater 现有 `buildWatchlaterSlots()` 不改代码即可运行；开发者可覆盖插件 SendBar / 图层；插件卸载后插槽回收。

### 阶段 4：MediaCore 插件迁移

- 弹幕、字幕、色彩、动态背景、片尾、互动视频改为 `getClock / snapshot / frame / setVideoFilter`。
- 音频与流媒体插件继续使用 `getVideoElement()`，以能力位门控。
- 验收：`getVideoElement()` 调用点只剩白名单。

### 阶段 5：功能 UI 抽离

建议按依赖从低到高：

1. 色彩面板、反馈面板（改动小，验证插件懒加载与样式注入）。
2. 音频面板 + Hi-Res 按钮 + 音频设置分区。
3. 字幕菜单 + 字幕图层。
4. 弹幕发送栏 + 弹幕设置 + 弹幕图层 + 弹幕图标。
5. 互动 / 互动视频图层（可选第二阶段）。
6. 右键菜单项与剩余功能图标。

每一步都保持“先加新路径、再切贡献、最后删旧路径”，避免一次性大爆炸。

### 阶段 6：核心清理与体积验收

- 删除核心中的插件专属组件、样式、图标、懒加载入口。
- 删除 `nova-video-player` 中的插件 UI 再导出。
- 更新 `manualChunks` 与 external。
- 执行构建、typecheck、测试、浏览器矩阵。
- 记录新的体积基线。

---

## 10. 验证与验收

### 10.1 静态检查

- `VideoPlayer.ts`：`this.videoEl` 为 0。
- `PlayerDocker.ts`：媒体写操作为 0（宿主与表现层除外）。
- `<video>` 创建点只有 `Html5MediaCore.mount()`。
- `packages/player/src` 不 import 任何 `packages/plugins/src` 文件。
- 核心组件不 import 已迁出的插件组件。
- TS/TSX 中 `common-svg-icon` 手写 DOM 为 0。
- 插件 UI 不手写 `lui-*` / `ui-*` DOM。

### 10.2 单元测试

- 菜单排序：
  - 位置 10 / 20 / 30 / 40 / 50 正常排序。
  - 位置 1000 自动落在末尾，不生成空行。
  - 两个同位置条目按 `order` / 注册顺序后移。
  - `visible` 为 false 的项不占行。
  - 卸载后重排。
- 快捷键：
  - 插件快捷键分组、排序、冲突拒绝。
  - 卸载后从面板消失。
  - `priority` 对匹配顺序生效。
- 设置：
  - 插件分区与开发者分区合并排序。
  - 高度累加正确。
  - 卸载后高度回收。
- 插槽：
  - 插件声明、开发者追加、`replace` 替换。
  - 插件默认内容与开发者 `slot: plugin.*` 覆盖：默认内容被抑制。
  - 多个开发者条目覆盖同一插件 slot 时按 `order` 渲染。
  - 开发者 `custom` / `native` 替换优先级高于插件。
  - 插件未安装时，指向其 slot id 的开发者条目被忽略。
  - watchlater 的 8 个现有插槽条目行为不变。
  - VNode / Node / string / SlotMount 四种内容。
  - 卸载清理。
- 插件生命周期：
  - 重复安装幂等。
  - 静态贡献在 SSR 可读。
  - 卸载无注册表残留。

### 10.3 浏览器矩阵

| 场景 | 验证点 |
| --- | --- |
| 无插件 | 基础播放、控制栏、右键菜单、快捷键面板正常；无空发送区 / 空字幕按钮 |
| 仅弹幕插件 | 发送栏、弹幕设置、弹幕图层、弹幕列表、D 键、Enter 发送 |
| 仅字幕插件 | 字幕按钮、字幕菜单、字幕图层、字幕快捷键 |
| 仅音频插件 | Hi-Res 按钮、音效面板两页、第二页音频分区、卸载后按钮消失 |
| 全部插件 | 控制栏顺序、右键菜单顺序、插槽叠加、面板互斥 |
| 运行期装卸 | `player.use` / `uninstallPlugin` 后 UI 与注册表即时更新 |
| SSR + hydrate | 首帧无插件内容闪烁、无 mismatch、无 window 访问 |
| PiP / 全屏 / 宽屏 | MediaCore 命令、状态回显、控制栏布局 |

### 10.4 体积验收

- 记录迁移前后 `dist` 各 chunk 原始大小。
- 扫描 `chunks/ui.js` 不含插件 token。
- 未安装插件时，插件 chunk 不加载。
- `@themelios/ui` 在工程构建中只保留 external 引用，不重复打包。

---

## 11. 风险与应对

| 风险 | 应对 |
| --- | --- |
| MediaCore 事件重复导致状态双写 | 按事件表逐项迁移，旧监听一次性删除；状态写入只留 `VideoPlayer.handleMediaEvent` |
| SSR 读取插件静态贡献时触碰 DOM | 静态贡献只允许纯数据与渲染函数，不执行 `install`；函数式内容只在客户端挂载期调用 |
| 插件声明式贡献与运行时贡献重复 | 以 `plugin + id` 去重，运行时覆盖静态；卸载按来源批量清理 |
| 菜单位置语义变化导致顺序回归 | 保留内置锚点与现有数值；新增排序单测；先在 demo 对比 |
| 插槽冲突 | 普通区域按 `order` + 注册顺序稳定排列；开发者 `replace` 优先于插件；指向插件 slot id 的开发者条目覆盖默认内容 |
| 插件样式迁移造成视觉回归 | 迁移时保留原类名；逐步改为 `@themelios/ui`；只允许 CSS 覆盖，不重写结构 |
| `@themelios/ui` external 后消费者未安装 | 在 `nova-video-player` 的 peer / dependency 中声明；文档与 demo 同步；构建时校验外部依赖 |
| 公开 API 删除导致业务破坏 | 仓库内消费者只有官方插件；删除前先迁移；对外提供迁移说明，必要时保留一个版本的告警 shim |
| 音频插件承担 Hi-Res 后与播放器状态耦合 | 播放器保留通用 `hiResChange` / 流切换接口；插件只负责按钮、面板、设置与能力检测 |
| 插件包体积增加 | 插件按入口动态加载；未装插件不进入主包；主包只保留核心 |
| 原生 MediaCore 阶段插件仍拿元素 | `getVideoElement()` 白名单 + `capabilities.audioTap/hasElement` 门控；EA 阶段强制改可空 |

---

## 12. 文件清单（预计）

新增：

- `packages/player/src/core/media/mediaCore.ts`
- `packages/player/src/core/media/html5MediaCore.ts`
- `packages/player/src/core/media/index.ts`
- `packages/player/src/core/settingRegistry.ts`
- `packages/player/src/core/menuOrder.ts`（稳定排序 / 密集压缩）
- `packages/player/src/core/pluginContributions.ts`（静态 + 运行时合并）
- `packages/player/src/types/pluginManifest.ts`（如需独立类型文件）
- `packages/plugins/src/danmaku/ui/*`
- `packages/plugins/src/subtitle/ui/*`
- `packages/plugins/src/audioeffect/ui/*`
- `packages/plugins/src/color/ui/*`
- `packages/plugins/src/top/ui/*`
- `docs/player-pluginization.md`（本文）

修改：

- `packages/player/src/player/VideoPlayer.ts`
- `packages/player/src/components/PlayerDocker.ts`
- `packages/player/src/components/Controls.ts`
- `packages/player/src/components/LeftControls.ts`
- `packages/player/src/components/RightControls.ts`
- `packages/player/src/components/Context.ts`
- `packages/player/src/components/HotkeyPanel.ts`
- `packages/player/src/components/SettingMenu.ts`
- `packages/player/src/components/VideoInfo.ts`
- `packages/player/src/core/plugin.ts`
- `packages/player/src/core/pluginManager.ts`
- `packages/player/src/core/hotkeyRegistry.ts`
- `packages/player/src/core/uiRegistry.ts`
- `packages/player/src/types/slots.ts`
- `packages/player/src/types/playerPort.ts`
- `packages/player/src/types/player.ts`
- `packages/player/src/types/events.ts`
- `packages/player/src/index.ts`
- `packages/player/vite.config.ts`
- `packages/plugins/src/danmaku/DanmakuPlugin.ts`
- `packages/plugins/src/subtitle/SubtitlePlugin.ts`
- `packages/plugins/src/audioeffect/AudioEffectPlugin.ts`
- `packages/plugins/src/color/ColorPlugin.ts`
- `packages/plugins/src/top/TopPlugin.ts`
- `packages/plugins/src/interaction/*`
- `packages/plugins/src/interactive-video/*`
- `packages/plugins/vite.config.ts`
- `packages/player/src/styles/style.scss`
- `apps/web` / `demo` 的样式入口与 `@themelios/ui` 依赖

删除（迁出后）：

- `packages/player/src/components/SendBar.ts`
- `packages/player/src/components/DmSetting.ts`
- `packages/player/src/components/RowDm.ts`
- `packages/player/src/components/SubtitleMenu.ts`
- `packages/player/src/components/SubtitleLayer.ts`
- `packages/player/src/components/AudioPanel.ts`
- `packages/player/src/components/ColorPanel.ts`
- `packages/player/src/components/FeedbackPanel.ts`
- `packages/player/src/styles/sendbar.scss`
- `packages/player/src/styles/dmsetting.scss`
- `packages/player/src/styles/subtitlemenu.scss`
- `packages/player/src/styles/subtitlelayer.scss`
- `packages/player/src/styles/audio-panel.scss`
- `packages/player/src/styles/colorpanel.scss`
- `packages/player/src/styles/feedbackpanel.scss`

---

## 13. 提交拆分建议

1. `feat(player): add MediaCore abstraction and move video ownership into media layer`
2. `refactor(player): route media commands and state through MediaCore`
3. `feat(player): add declarative plugin contributions and setting registry`
4. `feat(player): unify menu ordering and hotkey grouping`
5. `feat(player): unify plugin UI contributions with slots`
6. `refactor(plugins): consume MediaCore clock and frame`
7. `refactor(plugins): move audio panel, Hi-Res and audio settings into audio plugin`
8. `refactor(plugins): move subtitle menu and layer into subtitle plugin`
9. `refactor(plugins): move danmaku sendbar, settings and layer into danmaku plugin`
10. `refactor(player): remove plugin UI from core and externalize @themelios/ui`
11. `test(player): cover menu ordering, hotkey grouping, slot injection and plugin teardown`
12. `docs(player): update public API and migration guide`

每步都可独立构建、独立回滚。
