/**
 * ============================================
 * Input 输入框（nano-ui: bui-input → lui-input）
 * ============================================
 */

import {
  h,
  defineComponent,
  signal,
  Match,
  Show,
  Switch,
  onEffect,
  useTemplateRef,
} from "@themelios/framework/core";
import type { ComponentLifecycle } from "@themelios/framework/types";
import { rootClass } from "../shared";

export type InputType = "text" | "number" | "textarea";

export interface InputProps {
  /** 输入类型，默认 text */
  type?: InputType;
  /** 初始值 */
  value?: string | number;
  /** 占位符 */
  placeholder?: string;
  /** number 步长 */
  step?: number;
  /** number 最大值 */
  max?: number;
  /** number 最小值 */
  min?: number;
  /** 深色 */
  dark?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 值变化回调 */
  onInput?: (value: string) => void;
}

export interface InputApi {
  setValue: (value: string) => void;
  getValue: () => string;
}

export const Input = defineComponent<InputProps>(
  (props: InputProps, lifecycle: ComponentLifecycle) => {
    const value = signal<string>(String(props.value ?? ""));
    const inputRef = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>(lifecycle, "inputRef");

    const emitValue = (): void => {
      props.onInput?.(value.value);
    };

    const handleInput = (event: Event): void => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        value.value = target.value;
        emitValue();
      }
    };

    const step = (delta: number): void => {
      const num = Number(value.value || 0) + delta * (props.step ?? 1);
      const max = props.max ?? Infinity;
      const min = props.min ?? -Infinity;
      value.value = String(Math.min(max, Math.max(min, num)));
      emitValue();
    };

    const setValue = (next: string): void => {
      value.value = next;
      emitValue();
    };

    /** 输入值同步 DOM：统一走 onEffect，命令式 API 不再手动赋值 */
    onEffect(lifecycle, (): void => {
      const editor = inputRef.value;
      if (editor && editor.value !== value.value) editor.value = value.value;
    });

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("inputMounted", {
        setValue,
        getValue: () => value.value,
      } satisfies InputApi);
    };

    const type = props.type ?? "text";

    /** 多分支输入体：textarea / number / text 用 Switch + Match 表达 */
    const editor = h(
      Switch,
      {},
      h(
        Match,
        { when: () => type === "textarea" },
        h(
          "textarea",
          {
            class: "lui-input-input",
            placeholder: props.placeholder,
            disabled: Boolean(props.disabled),
            ref: "inputRef",
            onInput: handleInput,
          },
          () => value.value,
        ),
      ),
      h(
        Match,
        { when: () => type === "number" },
        h("input", {
          class: "lui-input-input",
          type: "number",
          placeholder: props.placeholder,
          value: value.value,
          step: props.step,
          max: props.max,
          min: props.min,
          disabled: Boolean(props.disabled),
          ref: "inputRef",
          onInput: handleInput,
        }),
      ),
      h("input", {
        class: "lui-input-input",
        type: "text",
        placeholder: props.placeholder,
        value: value.value,
        disabled: Boolean(props.disabled),
        ref: "inputRef",
        onInput: handleInput,
      }),
    );

    return h(
      "div",
      { class: rootClass("input", props) },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          { class: "lui-input-wrap" },
          editor,
          h(
            Show,
            { when: () => type === "number" },
            h(
              "div",
              { class: "lui-input-stepper" },
              h(
                "div",
                { class: "lui-input-stepper-half lui-input-stepper-up", onClick: () => step(1) },
                h("span", { class: "lui-input-arrow lui-input-arrow-up" }),
              ),
              h(
                "div",
                { class: "lui-input-stepper-half lui-input-stepper-down", onClick: () => step(-1) },
                h("span", { class: "lui-input-arrow lui-input-arrow-down" }),
              ),
            ),
          ),
        ),
      ),
    );
  },
);

export default Input;
