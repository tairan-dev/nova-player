/**
 * 弹幕插件样式聚合
 *
 * 运行时注入与 SSR 首屏内联共用同一份字符串来源：
 * - install 时经 injectPluginStyle 注入，覆盖发送栏 / 设置面板 / 类型选择 / 渲染层；
 * - SSR 入口经 `@themelios/plugins/ssr` 取 `danmakuSsrCss` 内联，避免直出的
 *   发送栏等到水合后才有样式。
 */

import danmakuCss from "./danmaku.scss?inline";
import sendbarCss from "./sendbar.scss?inline";
import dmsettingCss from "./dmsetting.scss?inline";
import selectionCss from "./selection.scss?inline";

/** 首屏 SSR 必需样式：发送栏及其随 DOM 直出的子面板 */
export const danmakuSsrCss: string = [sendbarCss, dmsettingCss, selectionCss].join(
  "\n",
);

/** 插件完整样式（含画面渲染层） */
export const danmakuStyles: string = [danmakuSsrCss, danmakuCss].join("\n");
