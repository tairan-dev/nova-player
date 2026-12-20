/**
 * ============================================
 * DanmakuSwitch 弹幕开关（nano-ui: bui-danmaku-switch）
 * ============================================
 */

import { h, defineComponent, signal, onEffect, useTemplateRef } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";

export type DanmakuSwitchState = 1 | 2 | 3;

export interface DanmakuSwitchProps {
  /** 初始选中（二态） */
  value?: boolean;
  /** 三态模式 */
  threeState?: boolean;
  /** 初始状态（三态：1 开 / 2 半 / 3 关） */
  state?: DanmakuSwitchState;
  /** 开态内容 */
  onContent?: VNode | string;
  /** 半态内容 */
  middleContent?: VNode | string;
  /** 关态内容 */
  offContent?: VNode | string;
  /** 深色 */
  dark?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 状态变化回调 */
  onChange?: (state: DanmakuSwitchState) => void;
}

export interface DanmakuSwitchApi {
  setState: (state: DanmakuSwitchState) => void;
  getState: () => DanmakuSwitchState;
}

export const DanmakuSwitch = defineComponent<DanmakuSwitchProps>(
  (props: DanmakuSwitchProps, lifecycle: ComponentLifecycle) => {
    const initial: DanmakuSwitchState = props.threeState
      ? (props.state ?? 3)
      : props.value
        ? 1
        : 3;
    const state = signal<DanmakuSwitchState>(initial);
    const inputRef = useTemplateRef<HTMLInputElement>(lifecycle, "inputRef");

    const apply = (next: DanmakuSwitchState): void => {
      state.value = next;
      props.onChange?.(next);
    };

    const handleChange = (event: Event): void => {
      if (props.disabled || !(event.target instanceof HTMLInputElement)) return;
      if (props.threeState) {
        apply(state.value === 1 ? 2 : state.value === 2 ? 3 : 1);
        return;
      }
      apply(event.target.checked ? 1 : 3);
    };

    /** 三态内容支持 VNode / 文本，用函数调用传入避免被当作响应式文本 */
    const onSlot = (): VNode | string => props.onContent ?? "";
    const middleSlot = (): VNode | string => props.middleContent ?? "";
    const offSlot = (): VNode | string => props.offContent ?? "";

    /** 三态选中 / 半选同步 DOM：统一走 onEffect，不再手动赋值 */
    onEffect(lifecycle, (): void => {
      const input = inputRef.value;
      if (!input) return;
      const checked = state.value !== 3;
      const indeterminate = state.value === 2;
      if (input.checked !== checked) input.checked = checked;
      if (input.indeterminate !== indeterminate) input.indeterminate = indeterminate;
    });

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("danmakuSwitchMounted", {
        setState: apply,
        getState: () => state.value,
      } satisfies DanmakuSwitchApi);
    };

    return h(
      "div",
      {
        class: [
          ...rootClass("danmaku-switch", props),
          { "lui-danmaku-switch-new": Boolean(props.threeState) },
          `lui-danmaku-switch-state-${state.value}`,
        ],
      },
      h(
        "div",
        { class: "lui-area" },
        h("input", {
          class: "lui-danmaku-switch-input",
          type: "checkbox",
          ref: "inputRef",
          checked: state.value !== 3,
          disabled: Boolean(props.disabled),
          onChange: handleChange,
        }),
        h(
          "label",
          { class: "lui-danmaku-switch-label" },
          h("span", { class: "lui-danmaku-switch-on" }, onSlot()),
          h("span", { class: "lui-danmaku-switch-middle" }, middleSlot()),
          h("span", { class: "lui-danmaku-switch-off" }, offSlot()),
        ),
      ),
    );
  },
);

export default DanmakuSwitch;
