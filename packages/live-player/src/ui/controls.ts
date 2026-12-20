/**
 * 面板内部通用控件（滑块 / 复选 / 分段选择）。
 *
 * 结构统一由 `@themelios/ui` 组件渲染，本文件只做业务包装：
 * - Slider → 标题行 + Progress（0-100）+ 自定义拖拽；
 * - Checkbox → Checkbox；
 * - Segmented → Radio（button 样式）。
 * 组件库控件非受控，外部整体替换时通过 `onMounted` 回传的 API 回推。
 */

import { h } from '@themelios/framework/core';
import type { ReadonlySignal } from '@themelios/framework/core';
import {
  Checkbox as LuiCheckbox,
  Progress as LuiProgress,
  Radio as LuiRadio,
} from '@themelios/ui';
import type { CheckboxApi, ProgressApi, RadioApi } from '@themelios/ui';
import type { VNode } from '@themelios/framework/types';
import { text } from './helpers';
/** 滑块参数。*/
export interface SliderProps {
  /** 标签。*/
  label: string;
  /** 当前值。*/
  value: ReadonlySignal<number>;
  /** 最小值。*/
  min: number;
  /** 最大值。*/
  max: number;
  /** 步长。*/
  step: number;
  /** 数值展示。*/
  format: (value: number) => string;
  /** 刻度值。*/
  marks?: number[];
  /** 值变化。*/
  onChange: (value: number) => void;
  /** 捕获组件库 API（外部整体回推时使用）。*/
  onMounted?: (api: ProgressApi) => void;
}

/** 滑块组件。*/
export function Slider(props: SliderProps): VNode {
  const percentOf = (value: number): number =>
    props.max === props.min ? 0 : ((value - props.min) / (props.max - props.min)) * 100;

  let api: ProgressApi | null = null;

  const updateFromClientX = (clientX: number, track: HTMLElement): void => {
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = props.min + ratio * (props.max - props.min);
    const next = Math.max(props.min, Math.min(props.max, Math.round(raw / props.step) * props.step));
    api?.setValue(percentOf(next));
    if (next !== props.value.value) props.onChange(next);
  };

  return h(
    'div',
    { class: 'nova-live-player-slider-row' },
    h(
      'div',
      { class: 'nova-live-player-slider-head' },
      h('span', { class: 'nova-live-player-slider-label' }, props.label),
      h('span', { class: 'nova-live-player-slider-value' }, text((): string => props.format(props.value.value))),
    ),
    h(
      'div',
      {
        class: 'nova-live-player-slider-track',
        onPointerdown: (event: PointerEvent): void => {
          const track = event.currentTarget as HTMLElement;
          event.preventDefault();
          updateFromClientX(event.clientX, track);
          const onMove = (moveEvent: PointerEvent): void => updateFromClientX(moveEvent.clientX, track);
          const stop = (): void => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', stop);
            window.removeEventListener('pointercancel', stop);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', stop);
          window.addEventListener('pointercancel', stop);
        },
      },
      h(LuiProgress, {
        dark: true,
        value: percentOf(props.value.value),
        steps: props.marks ? props.marks.map((mark) => ({ value: percentOf(mark) })) : null,
        onProgressMounted: (progressApi: ProgressApi): void => {
          api = progressApi;
          props.onMounted?.(progressApi);
        },
      }),
    ),
  );
}

/** 复选参数。*/
export interface CheckboxProps {
  /** 文案。*/
  label: string;
  /** 状态。*/
  checked: ReadonlySignal<boolean>;
  /** 变更。*/
  onChange: (checked: boolean) => void;
  /** 附加类名。*/
  className?: string;
  /** 捕获组件库 API（外部整体回推时使用）。*/
  onMounted?: (api: CheckboxApi) => void;
}

/** 复选框组件。*/
export function Checkbox(props: CheckboxProps): VNode {
  return h(
    'div',
    {
      class: ['nova-live-player-checkbox', props.className ?? ''],
      'data-name': props.className ?? '',
    },
    h(LuiCheckbox, {
      dark: true,
      name: props.label,
      value: props.checked.value,
      onChange: (checked: boolean): void => props.onChange(checked),
      onCheckboxMounted: (api: CheckboxApi): void => {
        props.onMounted?.(api);
      },
    }),
  );
}

/** 分段选择参数。*/
export interface SegmentedProps<T extends string | number> {
  /** 选项。*/
  options: ReadonlyArray<{ value: T; label: string }>;
  /** 当前值。*/
  value: ReadonlySignal<T>;
  /** 变更。*/
  onChange: (value: T) => void;
  /** 附加类名。*/
  className?: string;
  /** 捕获组件库 API（外部整体回推时使用）。*/
  onMounted?: (api: RadioApi) => void;
}

/** 分段选择组件。*/
export function Segmented<T extends string | number>(props: SegmentedProps<T>): VNode {
  return h(
    'div',
    { class: ['nova-live-player-segmented', props.className ?? ''] },
    h(LuiRadio, {
      style: 'button',
      dark: true,
      columnGap: 0,
      value: props.value.value,
      labels: props.options.map((option) => ({ value: option.value, name: option.label })),
      onChange: (value: string | number): void => props.onChange(value as T),
      onRadioMounted: (api: RadioApi): void => {
        props.onMounted?.(api);
      },
    }),
  );
}
