/**
 * 插件首屏 SSR 样式出口
 *
 * 插件在浏览器端通过 injectPluginStyle 注入完整样式；Node 端没有 document，
 * 但插槽内容（弹幕发送栏 / 字幕菜单）会随 SSR 直接输出首屏 DOM，
 * 因此这些组件的样式必须由应用在渲染时内联，否则首屏无样式。
 */
export { danmakuSsrCss } from './danmaku/styles';
export { subtitleSsrCss } from './subtitle/styles';
