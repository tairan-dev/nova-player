/**
 * ============================================
 * Progress 进度条（nano-ui: bui-progress → lui-progress）
 * ============================================
 */

import { h, defineComponent, signal, For, Show } from "@themelios/framework/core";
import type { ComponentLifecycle } from "@themelios/framework/types";
import { rootClass } from "../shared";

export interface ProgressStep {
  value: number;
  /** 档位显示名（数值文本命中档位时显示该名称，否则显示百分比） */
  name?: string;
}

export interface ProgressProps {
  /** 0-100 */
  value?: number;
  /** 档位标记 */
  steps?: ProgressStep[] | null;
  /** 数值文本宽度（传了才显示右侧数值） */
  valWidth?: number | null;
  /** 深色 */
  dark?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 变化回调 */
  onChange?: (value: number) => void;
}

export interface ProgressApi {
  setValue: (value: number) => void;
  getValue: () => number;
}

export const Progress = defineComponent<ProgressProps>(
  (props: ProgressProps, lifecycle: ComponentLifecycle) => {
    const current = signal<number>(Math.max(0, Math.min(100, props.value ?? 0)));

    /** 受控同步用：只写内部状态，不向外回调（业务侧自行处理交互回调） */
    const setValue = (value: number): void => {
      current.value = Math.max(0, Math.min(100, value));
    };

    /** 数值文本：命中带名称的档位时显示档位名，否则显示百分比（与旧 Slider 一致） */
    const displayValue = (): string => {
      const mark = props.steps?.find((step) => step.value === current.value);
      return mark?.name ?? `${Math.floor(current.value)}%`;
    };

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("progressMounted", {
        setValue,
        getValue: () => current.value,
      } satisfies ProgressApi);
    };

    return h(
      "div",
      { class: rootClass("progress", props) },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          { class: "lui-progress-wrap" },
          h(
            "div",
            { class: "lui-progress-bar", style: { width: `${current.value}%` } },
            h("span", { class: "lui-progress-dot" }),
          ),
          h(
            Show,
            { when: () => Boolean(props.steps && props.steps.length > 0) },
            h(
              "div",
              { class: "lui-progress-step" },
              h(For, {
                each: () => props.steps ?? [],
                key: (step: ProgressStep) => String(step.value),
                render: (step: ProgressStep) =>
                  h(
                    "div",
                    {
                      class: "lui-progress-item",
                      style: { left: `${step.value}%` },
                    },
                    h("div", { class: "lui-progress-lab" }),
                  ),
              }),
            ),
          ),
        ),
        h(
          Show,
          { when: () => Boolean(props.valWidth) },
          h(
            "div",
            {
              class: "lui-progress-val",
              style: { width: `${props.valWidth}px` },
            },
            () => displayValue(),
          ),
        ),
      ),
    );
  },
);

export default Progress;
