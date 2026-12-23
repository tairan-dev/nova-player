/**
 * nova-player umbrella 入口
 *
 * 仅做统一 re-export，让 `pnpm i nova-player` 一次拿到播放器与插件套件；
 * 注意 pnpm 默认不提升传递依赖，应用代码若直接 import `@themelios/plugins/dash`
 * 等子路径，仍需在应用侧把对应包声明为直接依赖。
 *
 * plugins 以命名空间导出：nova 与 plugins 都导出 Stream 系列
 * （BufferInfo/StreamPlugin 等）同名类型，平铺 star re-export 会产生
 * TS2308 歧义；`import { plugins } from 'nova-player'` 即可取用。
 */
export * from 'nova-video-player';
export * as plugins from '@themelios/plugins';
