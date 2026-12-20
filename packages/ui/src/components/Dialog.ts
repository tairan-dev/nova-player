/**
 * ============================================
 * Dialog 对话框（nano-ui: bui-dialog → lui-dialog）
 * ============================================
 */

import { h, defineComponent, signal, Show } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";
import { CloseIcon } from "../icons";

export interface DialogProps {
  /** 标题 */
  title?: string;
  /** 是否显示 */
  visible?: boolean;
  /** 内容 */
  body?: VNode;
  /** 关闭按钮图标（缺省内置关闭图标） */
  closeIcon?: () => VNode;
  /** 追加类名（业务样式钩子） */
  className?: string;
  /** 深色 */
  dark?: boolean;
  /** 关闭回调 */
  onClose?: () => void;
}

export interface DialogApi {
  show: () => void;
  hide: () => void;
  getValue: () => boolean;
}

export const Dialog = defineComponent<DialogProps>(
  (props: DialogProps, lifecycle: ComponentLifecycle) => {
    const visible = signal<boolean>(props.visible !== false);

    const show = (): void => { visible.value = true; };
    const hide = (): void => { visible.value = false; };

    const handleClose = (): void => {
      hide();
      props.onClose?.();
    };

    /** 插槽节点用函数调用传入，避免 VNode 被编译器当作响应式文本 */
    const bodySlot = (): VNode | null => props.body ?? null;

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("dialogMounted", {
        show,
        hide,
        getValue: () => visible.value,
      } satisfies DialogApi);
    };

    return h(
      "div",
      { class: rootClass("dialog", props, props.className) },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          { class: "lui-dialog-wrap", style: { display: visible.value ? "" : "none" } },
          h(
            Show,
            { when: () => Boolean(props.title) },
            h("div", { class: "lui-dialog-title" }, () => props.title ?? ""),
          ),
          h(
            "div",
            { class: "lui-dialog-body" },
            h(Show, { when: () => Boolean(props.body) }, bodySlot()),
          ),
          h(
            "div",
            { class: "lui-dialog-close", onClick: handleClose },
            props.closeIcon ? props.closeIcon() : CloseIcon(),
          ),
        ),
      ),
    );
  },
);

export default Dialog;
