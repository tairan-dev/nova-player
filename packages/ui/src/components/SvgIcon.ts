/**
 * ============================================
 * SvgIcon 图标容器（原 .common-svg-icon）
 * ============================================
 * 业务侧默认通过插槽传入 SVG 内容：
 *
 *   h(SvgIcon, { className: "xxx", "data-name": "close" }, CloseIcon())
 *
 * 无法用 VNode 表达的图标（带 defs / filter / use 的原始标记）走 markup：
 *
 *   h(SvgIcon, { markup: HIRES_MARKUP })
 *
 * 根节点同时保留 legacy 类 common-svg-icon，业务样式覆盖无需迁移。
 */

import { h, defineComponent } from "@themelios/framework/core";
import type { VNodeChild } from "@themelios/framework/types";

export interface SvgIconProps {
  /** 追加类名 */
  className?: string;
  /** 自定义行内样式 */
  style?: Record<string, string> | string;
  /** SVG 标记文本（与插槽内容二选一） */
  markup?: string;
  /** 图标内容（默认插槽） */
  children?: VNodeChild[];
  /** 其余属性原样透传（data-name / role / aria-* 等） */
  [key: string]: unknown;
}

/** 解析并挂载原始 SVG 标记（保留 defs / filter / use 结构） */
function renderMarkup(el: HTMLElement, markup: string): void {
  if (typeof DOMParser === "undefined") return;
  try {
    const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
    const root = parsed.documentElement;
    if (!root || root.nodeName.toLowerCase() !== "svg") return;
    el.replaceChildren(el.ownerDocument.importNode(root, true));
  } catch {
    // 非法标记不阻断图标容器渲染
  }
}

/** 归一化 class（字符串 / 数组 / 条件对象） */
function collectClass(value: unknown): string[] {
  if (typeof value === "string") return value.split(/\s+/).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(collectClass);
  if (value !== null && typeof value === "object") {
    return Object.keys(value).filter((key) =>
      Boolean((value as Record<string, unknown>)[key]),
    );
  }
  return [];
}

export const SvgIcon = defineComponent<SvgIconProps>((props) => {
  const children = Array.isArray(props.children) ? props.children : [];
  const attrs: Record<string, unknown> = {};

  for (const key in props) {
    if (
      key === "children" ||
      key === "className" ||
      key === "style" ||
      key === "markup" ||
      key === "class"
    ) {
      continue;
    }
    attrs[key] = props[key];
  }

  attrs.class = [
    "lui-svg-icon",
    "common-svg-icon",
    ...collectClass(props.className),
    ...collectClass(props.class),
  ].join(" ");

  if (props.style !== undefined) {
    attrs.style = props.style;
  }
  if (typeof props.markup === "string" && props.markup !== "") {
    const markup = props.markup;
    attrs.ref = (el: unknown): void => {
      if (el instanceof HTMLElement) renderMarkup(el, markup);
    };
  }

  return h("span", attrs, ...children);
});

export default SvgIcon;
