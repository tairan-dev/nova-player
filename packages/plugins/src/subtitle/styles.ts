/**
 * 字幕插件样式聚合
 *
 * 字幕菜单随插件 slots 直出 SSR，菜单本体样式需要随首屏内联，
 * 否则水合前会以无样式 DOM 出现。
 */

import subtitleMenuCss from "./subtitlemenu.scss?inline";

/** 首屏 SSR 必需样式：控制栏字幕菜单 */
export const subtitleSsrCss: string = subtitleMenuCss;
