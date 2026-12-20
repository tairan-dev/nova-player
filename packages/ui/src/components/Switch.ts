/**
 * ============================================
 * Switch 开关（nano-ui: bui-switch → lui-switch）
 * ============================================
 */

import { h, defineComponent, signal, Show, onEffect, useTemplateRef } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";

export interface SwitchProps {
  /** 初始选中 */
  value?: boolean;
  /** 文字 */
  name?: string;
  /** 圆点内图标 / 内容 */
  content?: VNode | string;
  /** 红点 */
  redDot?: boolean;
  /** 深色 */
  dark?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 变化回调 */
  onChange?: (value: boolean) => void;
}

export interface SwitchApi {
  setValue: (value: boolean) => void;
  getValue: () => boolean;
}

export const Switch = defineComponent<SwitchProps>(
  (props: SwitchProps, lifecycle: ComponentLifecycle) => {
    const checked = signal<boolean>(Boolean(props.value));
    const inputRef = useTemplateRef<HTMLInputElement>(lifecycle, "inputRef");

    /** 受控同步用：只写内部状态，不向外回调（用户点击才触发 onChange） */
    const setValue = (value: boolean): void => {
      if (props.disabled) return;
      checked.value = value;
    };

    const handleChange = (event: Event): void => {
      if (props.disabled || !(event.target instanceof HTMLInputElement)) return;
      checked.value = event.target.checked;
      props.onChange?.(checked.value);
    };

    /** 圆点内容支持 VNode / 文本，用函数调用传入避免被当作响应式文本 */
    const contentSlot = (): VNode | string => props.content ?? "";

    /** 选中状态同步 DOM：统一走 onEffect，不再在命令式 API 里手动赋值 */
    onEffect(lifecycle, (): void => {
      const input = inputRef.value;
      if (input && input.checked !== checked.value) input.checked = checked.value;
    });

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("switchMounted", {
        setValue,
        getValue: () => checked.value,
      } satisfies SwitchApi);
    };

    return h(
      "div",
      { class: rootClass("switch", props) },
      h(
        "div",
        { class: "lui-area" },
        h("input", {
          class: "lui-switch-input",
          type: "checkbox",
          ref: "inputRef",
          checked: checked.value,
          disabled: Boolean(props.disabled),
          onChange: handleChange,
        }),
        h(
          "label",
          { class: "lui-switch-label" },
          h(
            "span",
            { class: "lui-switch-name" },
            () => props.name ?? "",
            h(
              Show,
              { when: () => Boolean(props.redDot) },
              h("span", { class: "lui-switch-reddot" }),
            ),
          ),
          h(
            "span",
            { class: "lui-switch-body" },
            h("span", { class: "lui-switch-dot" }, h("span", null, contentSlot())),
          ),
        ),
      ),
    );
  },
);

export default Switch;
