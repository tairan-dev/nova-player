/**
 * ============================================
 * Collapse 折叠面板（nano-ui: bui-collapse）
 * ============================================
 */

import { h, defineComponent, Show, signal } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";

export interface CollapseProps {
  /** 初始展开 */
  value?: boolean;
  /** 收起文案 */
  foldText?: string;
  /** 展开文案 */
  unfoldText?: string;
  /** 是否可折叠 */
  canCollapse?: boolean;
  /** 头部额外内容 */
  header?: VNode;
  /** 折叠箭头图标（缺省展示 foldText/unfoldText 文案） */
  icon?: () => VNode;
  /** 面板内容 */
  body?: VNode;
  /** 展开后的内容高度（px）；提供时通过 height 过渡实现折叠动画 */
  bodyHeight?: number;
  /** 追加类名（业务样式钩子） */
  className?: string;
  /** 深色 */
  dark?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 变化回调 */
  onChange?: (value: boolean) => void;
}

export interface CollapseApi {
  unfold: () => void;
  fold: () => void;
  toggle: () => void;
  getValue: () => boolean;
}

export const Collapse = defineComponent<CollapseProps>(
  (props: CollapseProps, lifecycle: ComponentLifecycle) => {
    const open = signal<boolean>(Boolean(props.value));
    const canCollapse = props.canCollapse !== false;

    const setOpen = (next: boolean): void => {
      if (!canCollapse) return;
      open.value = next;
      props.onChange?.(next);
    };

    const unfold = (): void => setOpen(true);
    const fold = (): void => setOpen(false);
    const toggle = (): void => setOpen(!open.value);

    /** 插槽节点用函数调用传入，避免 VNode 被编译器当作响应式文本 */
    const headerSlot = (): VNode | null => props.header ?? null;
    const bodySlot = (): VNode | null => props.body ?? null;

    /** 折叠容器高度：提供 bodyHeight 时用数值高度驱动 height 过渡 */
    const bodyStyle = (): Record<string, string> | undefined => {
      if (props.bodyHeight === undefined) {
        return open.value ? undefined : { height: "0px" };
      }
      return { height: `${open.value ? props.bodyHeight : 0}px` };
    };

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("collapseMounted", {
        unfold,
        fold,
        toggle,
        getValue: () => open.value,
      } satisfies CollapseApi);
    };

    return h(
      "div",
      { class: rootClass("collapse", props, props.className) },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          {
            class: [
              "lui-collapse-wrap",
              { "lui-collapse-wrap-folded": !open.value },
            ],
          },
          h(
            "div",
            { class: "lui-collapse-header", onClick: canCollapse ? toggle : undefined },
            h(
              "div",
              { class: "lui-collapse-arrow" },
              h(
                "span",
                { class: "lui-collapse-arrow-text" },
                props.icon
                  ? h("span", { class: "arrow-icon" }, props.icon())
                  : (): string =>
                      open.value ? (props.unfoldText ?? "") : (props.foldText ?? ""),
              ),
            ),
            h(Show, { when: () => Boolean(props.header) }, headerSlot()),
          ),
          h(
            "div",
            {
              class: "lui-collapse-body",
              style: bodyStyle(),
            },
            h(Show, { when: () => Boolean(props.body) }, bodySlot()),
          ),
        ),
      ),
    );
  },
);

export default Collapse;
