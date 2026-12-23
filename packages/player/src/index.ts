/**
 * ============================================
 * Nova 核心播放器（基于 Themelios 框架）
 * ============================================
 *
 * 使用方式：
 * import { VideoPlayer } from 'nova-video-player';
 *
 * const player = new VideoPlayer({
 *   src: 'video.mp4',
 *   container: '#player-container'
 * });
 */

// 内置语言包：播放器入口自动注册（framework 不再持有语言包）
import './i18n/locales';

// PlayerDocker 注册：core 层的 VideoPlayer 不直接依赖 components，
// 由包入口完成绑定，避免 core/ui 打包后形成运行时循环依赖（chunk 环）。
import { PlayerDocker } from './components/PlayerDocker';
import { registerPlayerDocker } from './core/playerDocker';

registerPlayerDocker(PlayerDocker);

// 语言包 bundle：外部需要原始词条（覆盖 / SSR 注入）时按需引用
export { bundledEnUS, bundledZhCN } from './i18n/locales';

// 导出播放器
export { VideoPlayer } from './player';

// 导出便捷入口（createPlayer / mountPlayer / 实例查询）
// 此前只定义在 src/player/index.ts，未从包入口导出，消费者无法使用
export { createPlayer, mountPlayer, getPlayerInstance } from './player';

// 导出播放器配置与契约类型（PlayerConfig / UiConfig / PlayerEvents / PlayerMethods …）
export * from './types/player';

// 导出播放器事件与枚举（PlayerEventEnum / PlayerMethodEnum / PlayerEventMap …）
export * from './types/events';

// 弹幕 / 字幕 / 流媒体契约与配置类型：归属播放器应用层（原 framework types/）
export * from './types/danmaku';
export * from './types/subtitle';
export * from './types/streamPlugin';
export * from './types/callbacks';
// 进度条扩展 API：预览图 / 高能进度条数据均由外部 Provider 提供
export type { ProgressPreviewFrame, ProgressPreviewProvider, EnergyProgressData, EnergyProgressProvider } from './types/player';

// 组件库组件透出：业务层与开发者插槽统一从 nova-video-player 取组件，
// 避免应用再引入一份 @themelios/ui 运行时；插件自己的面板不再经由核心出口
export {
  Button,
  Checkbox,
  Collapse,
  ColorPicker,
  Dialog,
  Dropdown,
  Input,
  LongList,
  Radio,
  Select,
  Switch,
  Tabs,
} from '@themelios/ui';
export type {
  ButtonProps,
  CheckboxProps,
  CheckboxApi,
  CollapseProps,
  CollapseApi,
  ColorPickerProps,
  ColorPickerApi,
  DialogProps,
  DialogApi,
  DropdownProps,
  DropdownApi,
  DropdownItem,
  InputProps,
  InputApi,
  LongListProps,
  LongListApi,
  LongListRow,
  RadioProps,
  RadioApi,
  RadioStyle,
  SelectProps,
  SelectApi,
  SwitchProps,
  SwitchApi,
  TabsProps,
  TabsApi,
  TabsType,
} from '@themelios/ui';
export type {
  PluginActionContext,
  PluginHotkeyDefinition,
  PluginMenuDefinition,
  PluginSettingSection,
  PluginSettingSectionHost,
  PluginUiContribution,
  PluginUiRegion,
} from './core/plugin';
export type { PlayerPort, PlayerUiHost } from './types/playerPort';
export type {
  MediaClock,
  MediaClockEvent,
  MediaRect,
  MediaSurface,
  NativeMediaBridge,
  NativePlaybackStats,
  NativeQualityLevel,
  NativeQualityMode,
  PlaybackStatsSnapshot,
} from './types/mediaSurface';
export { createNativeMediaSurface, createVideoMediaSurface } from './utils/mediaSurface';

// 面板懒加载入口：插件通过播放器注册面板时按需加载组件与样式
export const loadPanelStyles = (): Promise<
  typeof import('./components/LazyPanelStyles')
> => import('./components/LazyPanelStyles');

// 插件快捷键注册契约
export type { HotkeyConfig, HotkeyContext, HotkeyHandlers, HotkeyBinding } from './core/hotkeys';
export type { HotkeyRegistration, HotkeyRegistry } from './core/hotkeyRegistry';
export type {
  UiMenuRegistration,
  UiPanelRegistration,
  UiPanelMountContext,
  UiRegistry,
} from './core/uiRegistry';
export { createUiRegistry } from './core/uiRegistry';
export type { StateManager, EventBus, HookSystem } from '@themelios/framework/core';

// 字幕解析工具（原 framework utils/subtitle，归属播放器应用层）
export * from './utils/subtitle';
// 高能进度条数据工具
export * from './utils/media/energyProgress';
// 计数格式化工具（弹幕数 / 在线人数）
export * from './utils/formatCount';

// 导出插件相关（从 plugins 包）
export type { Plugin, PluginContext, PluginOptions } from './core/plugin';
export { PlayerHooks } from './core/plugin';

// 导出事件系统
export { createEventBus } from '@themelios/framework/events';
export type { EventHandler } from '@themelios/framework/events';

// 导出错误处理系统
export { ErrorHandler, createErrorHandler, ErrorLevel, ErrorType } from '@themelios/framework/error';

export type { ErrorInfo, ErrorHandlerConfig } from '@themelios/framework/error';

// 导出清单协议判定（唯一实现，供流媒体插件按内容判定协议）
export { detectManifestProtocol, isSegmentBaseManifest, isMediaManifestLike, resolveManifestProtocolProfile } from './utils/media/manifestProtocol';
export type { ManifestProtocol, ManifestSegmentMode, ManifestProtocolProfile } from './utils/media/manifestProtocol';

// 导出运行态常量与能力探测（插件构建以 nova-video-player 为 external，
// 必须经公开出口引用，否则 rollup 会把 player 内部模块打进插件 dist）
export { PlayerStateKeyEnum, StateContext } from './store/runtimeState';
export { BrowserCapabilityDetector } from './utils/browserCapabilityDetector';

// 导出插件 / 直播播放器 d.ts 引用的内部类型（dist 声明改写后统一走公开出口）
export type { PlayerStateMap, RuntimeStateManager } from './store/runtimeState';

/**
 * 插件组件公共运行时契约
 *
 * 播放器内置插件（弹幕发送栏 / 字幕菜单 / 音效与色彩面板）已迁出核心，
 * 组件文件在插件包内仍需访问组件上下文的同一实例，故经公开出口透出。
 */
export { PlayerContext, createReplaceResolver } from './types/slots';
export { useComponentUnmount } from './core/componentUnmount';
export type { PlayerPluginFlags } from './components/PlayerDocker';
export { PluginManager } from './core/pluginManager';

// 导出插槽类型与挂载助手（插件 / 配置共用）
export type { SlotContent, SlotMount, SlotContext, SlotEntry, SlotEntryContent, SlotId, RegionSlotId, PluginSlotId, PluginSlotDefinition, PluginSlotItem, NativeControlKey } from './types/slots';
export {
  mountRegionSlots,
  mountReplacementSlots,
  resolveEffectiveSlots,
  collectRegionEntries,
  pickSlotEntries,
} from './types/slots';

// 导出 Themelios 运行时（Top/Ending 插件视图使用，避免重复打包框架）
export { h, mount, destroy, defineComponent, useTemplateRef, signal, Fragment, For, onEffect, t } from '@themelios/framework/core';
export { Plus, Issue } from './components/icons';
export { rafTimeout, cancelRaf } from '@themelios/framework/utils/rafTimeout';
export type { AnimationFrameID } from '@themelios/framework/utils/rafTimeout';
// 面板内浮层提示（tip / toast）由 @themelios/ui 的独立组件 Tip 承担，
// 经上方组件库出口透出；不再有命令式挂 body 的 PanelFloater。
export { LottieIcon, Tip } from '@themelios/ui';
export type { LottieIconApi, TipApi, TipProps, TipPlacement, TipKind, TipShowOptions } from '@themelios/ui';

// 导出插件视图公共类型
export type { VNode, ComponentLifecycle } from '@themelios/framework/types';
export type { EndingRelatedItem, EndingUpInfo, InteractiveBacktrackItem, PlayerScene } from './types/player';
