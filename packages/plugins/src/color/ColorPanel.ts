/**
 * ============================================
 * 色彩调整面板组件 (ColorPanel)
 * ============================================
 * 行为：三条滑杆（饱和度 / 亮度 / 对比度，0-200，默认 100）拖动时通过
 * 回调通知上层，由上层将 CSS filter 写入 .nova-player-video 元素；重置恢复默认。
 *
 * 组件迁移：自写 `ui-slider` / `ui-button` 结构删除，滑杆改用 @themelios/ui Slider、
 * 重置按钮改用 @themelios/ui Button；面板值（0-200）与组件库滑杆值（0-100）
 * 在业务层换算，固定深色皮肤的差异由 colorpanel.scss 业务作用域覆盖。
 */

import { h, defineComponent, t, signal, onEffect } from '@themelios/framework/core';
import type { Signal } from "@themelios/framework/core";
import type { ComponentLifecycle } from "@themelios/framework/types";
import type { VNode } from "@themelios/framework/types";
import { Slider as LuiSlider, Button as LuiButton, SvgIcon } from "@themelios/ui";

/** 滑杆数值上限 */
const SLIDER_MAX = 200;

/** 滑杆默认值（对应滤镜 100%，即不做调整） */
const SLIDER_DEFAULT = 100;

/**
 * 色彩调整面板组件 Props 接口
 */
export interface ColorPanelProps {
  /** 关闭面板的回调函数 */
  onClose?: () => void;
  /** 饱和度变化时的回调函数（0-200） */
  onSaturateChange?: (value: number) => void;
  /** 亮度变化时的回调函数（0-200） */
  onBrightnessChange?: (value: number) => void;
  /** 对比度变化时的回调函数（0-200） */
  onContrastChange?: (value: number) => void;
  /** 重置色彩参数的回调函数 */
  onReset?: () => void;
}

/**
 * 色彩调整面板对外暴露的 API
 */
export interface ColorPanelApi {
  /** 打开面板 */
  open: () => void;
  /** 关闭面板 */
  close: () => void;
  /** 设置饱和度（0-200） */
  setSaturate: (value: number) => void;
  /** 设置亮度（0-200） */
  setBrightness: (value: number) => void;
  /** 设置对比度（0-200） */
  setContrast: (value: number) => void;
  /** 重置为默认值 */
  reset: () => void;
}

/** 关闭图标（与既有实现的 Close 图标一致） */
const CloseIcon = (): VNode =>
  h(
    "svg",
    {
      viewBox: "0 0 1024 1024",
      version: "1.1",
      xmlns: "http://www.w3.org/2000/svg",
    },
    h("path", {
      d: "M512 444.16l297.088-297.088c17.088-17.152 46.208-15.872 64.96 2.88 18.752 18.752 20.032 47.872 2.88 64.96L579.904 512l297.024 297.088c17.152 17.088 15.872 46.208-2.88 64.96-18.752 18.752-47.872 20.032-64.96 2.88L512 579.904l-297.088 297.024c-17.088 17.152-46.208 15.872-64.96-2.88-18.752-18.752-20.032-47.872-2.88-64.96L444.096 512 147.072 214.912c-17.152-17.088-15.872-46.208 2.88-64.96 18.752-18.752 47.872-20.032 64.96-2.88L512 444.096z",
    }),
  );

/** 组件库滑杆挂载后暴露的 API（只需要 setValue） */
interface SliderApiLike {
  setValue: (value: number) => void;
}

/**
 * 色彩调整面板组件
 */
export const ColorPanel = defineComponent<ColorPanelProps>(
  (props, lifecycle: ComponentLifecycle) => {
    // ============================================
    // 状态数据（响应式信号：滑杆值 / 数值文本 / 面板显隐）
    // ============================================

    /** 当前饱和度值（0-200） */
    const saturateSignal = signal<number>(SLIDER_DEFAULT);

    /** 当前亮度值（0-200） */
    const brightnessSignal = signal<number>(SLIDER_DEFAULT);

    /** 当前对比度值（0-200） */
    const contrastSignal = signal<number>(SLIDER_DEFAULT);

    /**
     * 响应式信号：面板可见性
     * 信号在根节点 class 数组+对象形式中被读取，编译期提取到 __reactiveAttrs，
     * mount 时注册 effect，信号变化时自动 normalizeClass 重新应用
     */
    const visibleSignal = signal<boolean>(false);

    // ============================================
    // 组件库滑杆 API（受控同步用）
    // ============================================

    let saturateApi: SliderApiLike | null = null;
    let brightnessApi: SliderApiLike | null = null;
    let contrastApi: SliderApiLike | null = null;

    /**
     * 将滑杆数值限制在有效区间内
     * @param value - 原始数值
     * @returns 限制后的数值（0-200）
     */
    const clampValue = (value: number): number =>
      Math.min(SLIDER_MAX, Math.max(0, Math.round(value)));

    /** 面板值（0-200）→ 组件库滑杆值（0-100） */
    const toPercent = (value: number): number => (value / SLIDER_MAX) * 100;

    /**
     * 设置饱和度
     * @param value - 新的饱和度值（0-200）
     */
    const setSaturate = (value: number): void => {
      saturateSignal.value = clampValue(value);
    };

    /**
     * 设置亮度
     * @param value - 新的亮度值（0-200）
     */
    const setBrightness = (value: number): void => {
      brightnessSignal.value = clampValue(value);
    };

    /**
     * 设置对比度
     * @param value - 新的对比度值（0-200）
     */
    const setContrast = (value: number): void => {
      contrastSignal.value = clampValue(value);
    };

    /** 重置三条滑杆为默认值并通知上层 */
    const reset = (): void => {
      setSaturate(SLIDER_DEFAULT);
      setBrightness(SLIDER_DEFAULT);
      setContrast(SLIDER_DEFAULT);
      props.onSaturateChange?.(SLIDER_DEFAULT);
      props.onBrightnessChange?.(SLIDER_DEFAULT);
      props.onContrastChange?.(SLIDER_DEFAULT);
      props.onReset?.();
    };

    // ============================================
    // 显隐控制（nova-player-panel-active 类机制，与既有实现一致）
    // ============================================

    /**
     * 显示面板：更新信号（响应式系统自动同步根节点 nova-player-panel-active 类）
     */
    const open = (): void => {
      visibleSignal.value = true;
    };

    /**
     * 隐藏面板：更新信号（响应式系统自动同步根节点 nova-player-panel-active 类）
     */
    const close = (): void => {
      visibleSignal.value = false;
    };

    // ============================================
    // 受控同步：面板值信号 → 组件库滑杆 setValue
    // ============================================

    onEffect(lifecycle, () => {
      saturateApi?.setValue(toPercent(saturateSignal.value));
      brightnessApi?.setValue(toPercent(brightnessSignal.value));
      contrastApi?.setValue(toPercent(contrastSignal.value));
    });

    // ============================================
    // 生命周期钩子
    // ============================================

    /**
     * 组件挂载后：通过事件向外暴露控制方法
     */
    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("colorPanelMounted", {
        open,
        close,
        setSaturate,
        setBrightness,
        setContrast,
        reset,
      } satisfies ColorPanelApi);
    };

    // ============================================
    // 渲染
    // ============================================

    /**
     * 渲染单条滑杆（组件库 Slider + 业务值换算）
     * @param valueSignal - 面板值信号（0-200）
     * @param onApi - 捕获组件库滑杆 API
     * @param onChange - 拖拽/点击引起的面板值变化（0-200）
     * @returns 滑杆虚拟节点
     */
    const renderSlider = (
      valueSignal: Signal<number>,
      onApi: (api: SliderApiLike) => void,
      onChange: (value: number) => void,
    ): VNode =>
      h(
        "div",
        { class: "nova-player-color-panel-slider" },
        h(LuiSlider, {
          value: toPercent(valueSignal.value),
          onChange: (value: number) => {
            const next = clampValue((value / 100) * SLIDER_MAX);
            valueSignal.value = next;
            onChange(next);
          },
          onSliderMounted: onApi,
        }),
      );

    return h(
      "div",
      {
        // 响应式 class：编译期将含 signal.value 的数组提取到 __reactiveAttrs，
        // mount 时注册 effect，visibleSignal 变化时自动 normalizeClass 重新应用
        class: [
          "nova-player-color-panel",
          { "nova-player-panel-active": visibleSignal.value },
        ],
      },
      h(
        "div",
        { class: "nova-player-color-panel-title" },
        "色彩调整",
        h(
          "span",
          {
            class: "nova-player-color-panel-close",
            onClick: () => {
              close();
              props.onClose?.();
            },
          },
          h(SvgIcon, null, CloseIcon()),
        ),
      ),
      h(
        "div",
        { class: "nova-player-color-panel-saturate nova-player-color-wrap" },
        h(
          "div",
          { class: "nova-player-color-panel-name" },
          t("player.ui.colorpanel.saturation"),
        ),
        renderSlider(
          saturateSignal,
          (api) => {
            saturateApi = api;
          },
          (value) => props.onSaturateChange?.(value),
        ),
        h(
          "div",
          { class: "nova-player-color-panel-value" },
          () => String(saturateSignal.value),
        ),
      ),
      h(
        "div",
        { class: "nova-player-color-panel-brightness nova-player-color-wrap" },
        h(
          "div",
          { class: "nova-player-color-panel-name" },
          t("player.ui.colorpanel.brightness"),
        ),
        renderSlider(
          brightnessSignal,
          (api) => {
            brightnessApi = api;
          },
          (value) => props.onBrightnessChange?.(value),
        ),
        h(
          "div",
          { class: "nova-player-color-panel-value" },
          () => String(brightnessSignal.value),
        ),
      ),
      h(
        "div",
        { class: "nova-player-color-panel-contrast nova-player-color-wrap" },
        h(
          "div",
          { class: "nova-player-color-panel-name" },
          t("player.ui.colorpanel.contrast"),
        ),
        renderSlider(
          contrastSignal,
          (api) => {
            contrastApi = api;
          },
          (value) => props.onContrastChange?.(value),
        ),
        h(
          "div",
          { class: "nova-player-color-panel-value" },
          () => String(contrastSignal.value),
        ),
      ),
      h(
        "div",
        { class: "nova-player-color-panel-reset" },
        h(
          "div",
          { class: "nova-player-color-panel-btn" },
          h(LuiButton, {
            // 原实现按钮无边框、背景由业务包裹层提供，故用无修饰的 default
            type: "default",
            text: t("player.ui.colorpanel.reset"),
            onClick: reset,
          }),
        ),
      ),
    );
  },
);
