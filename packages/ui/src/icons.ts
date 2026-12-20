/**
 * ============================================
 * @themelios/ui 图标集
 * ============================================
 * 与 nano-ui（bui-*）组件配套的最小内联 SVG 图标。
 * 全部返回 VNode，可在 SSR 与客户端编译器中安全使用。
 */

import { h } from "@themelios/framework/core";
import type { VNode } from "@themelios/framework/types";

const svg = (children: VNode[], viewBox = "0 0 24 24"): VNode =>
  h(
    "svg",
    { viewBox, version: "1.1", xmlns: "http://www.w3.org/2000/svg", "aria-hidden": "true" },
    ...children,
  );

/**
 * 复选框专用 SVG：把颜色兜底写进 svg 的 inline style
 *
 * 为什么不能只靠样式表：`@themelios/live-player` 等包会把组件库样式**内联进自己的
 * 产物**，只升级 @themelios/ui 时它可能还是旧样式（给 svg 设 fill/stroke、无 color），
 * 复选框就会变成「白底无勾」。
 *
 * 这里 inline 写 `color: var(--lui-checkbox-icon-color, <兜底>)`：
 * - 新样式表定义了 --lui-checkbox-icon-color → 悬停 / 勾选 / 禁用 / 深色全部跟随；
 * - 旧样式表没有该变量 → 用兜底色（未选中 #ccd0d7，选中主题色），图标永远可见。
 * 内联 style 是标准 CSS，SVG 表现属性里直接写 var() 在部分浏览器不生效，故走 style。
 */
const checkboxSvg = (color: string, ...children: VNode[]): VNode =>
  h(
    "svg",
    {
      viewBox: "0 0 24 24",
      version: "1.1",
      xmlns: "http://www.w3.org/2000/svg",
      "aria-hidden": "true",
      style: `color: ${color}`,
    },
    ...children,
  );

/** 复选框未选中兜底色（与历史描边色一致，深浅背景下都可见） */
const CHECKBOX_IDLE_COLOR =
  "var(--lui-checkbox-icon-color, #ccd0d7)";
/** 复选框选中兜底色：优先业务主题色，再退回 bilibili 蓝 */
const CHECKBOX_ACTIVE_COLOR =
  "var(--lui-checkbox-icon-color, var(--nova-primary-color, #00a1d6))";

/** 复选框：未选中（圆角方框） */
export const CheckboxDefaultIcon = (): VNode =>
  checkboxSvg(
    CHECKBOX_IDLE_COLOR,
    h("rect", {
      x: "3",
      y: "3",
      width: "18",
      height: "18",
      rx: "3",
      fill: "none",
      // 描边取 currentColor = 上面的 inline color
      stroke: "currentColor",
      "stroke-width": "2",
    }),
  );

/**
 * 复选框：选中（圆角方框 + 对勾镂空）
 *
 * 对勾是方框上的「洞」（fill-rule=evenodd），不是固定白色描边：
 * 方框颜色跟随 currentColor，勾的颜色自动取面板底色。
 * 这样即使业务面板给了白色方框、或样式表版本不匹配，
 * 也不会出现「白色方块 + 白色勾 = 看不到勾」的问题。
 */
export const CheckboxSelectedIcon = (): VNode =>
  checkboxSvg(
    CHECKBOX_ACTIVE_COLOR,
    h("path", {
      fill: "currentColor",
      "fill-rule": "evenodd",
      d: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2.53 9.47a1 1 0 0 0 0 1.42l2.4 2.4a1 1 0 0 0 1.42 0l5.3-5.3a1 1 0 0 0-1.42-1.42l-4.59 4.6-1.69-1.7a1 1 0 0 0-1.42 0z",
    }),
  );

/** 单选：未选中 */
export const RadioDefaultIcon = (): VNode =>
  svg([
    h("circle", {
      cx: "12",
      cy: "12",
      r: "8",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
    }),
  ]);

/** 单选：选中 */
export const RadioSelectedIcon = (): VNode =>
  svg([
    h("circle", { cx: "12", cy: "12", r: "8", fill: "currentColor" }),
    h("circle", { cx: "12", cy: "12", r: "3", fill: "#fff" }),
  ]);

/** 下拉箭头 */
export const ChevronDownIcon = (): VNode =>
  svg([
    h("path", {
      d: "M5 9l7 7 7-7",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ]);

/** 关闭 */
export const CloseIcon = (): VNode =>
  svg([
    h("path", {
      d: "M6 6l12 12M18 6L6 18",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
    }),
  ]);

/** 左/右箭头（swiper 两侧） */
export const EnterIcon = (): VNode =>
  svg([
    h("path", {
      d: "M9 5l7 7-7 7",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ]);

/** 滑块默认 thumb 图标 */
export const ThumbIcon = (): VNode =>
  svg([
    h("circle", { cx: "12", cy: "12", r: "9", fill: "currentColor" }),
  ]);
