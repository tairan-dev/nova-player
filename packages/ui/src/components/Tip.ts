/**
 * ============================================
 * Tip 面板内浮层提示组件（@themelios/ui 独立组件）
 * ============================================
 * 用于「面板内部选项」的 hover 提示（tip）与「按钮上方」的轻提示（toast）。
 * 与组件库其它组件一致：defineComponent + signal 驱动渲染，业务方在自己的
 * VNode 树里 h(Tip, ...) 声明使用，挂载后经 onTipMounted 拿到 show/hide API。
 *
 * 设计约束（与调用方约定）：
 * - 不挂 document.body、不挂 PlayerDocker；气泡 DOM 就是本组件渲染的节点，
 *   随使用方组件一起挂载 / 销毁，无全局单例、无跨组件 DOM 操作；
 * - 动画沿用控制栏 Tooltips 的写法：CSS 仅对 transform / opacity 做 transition，
 *   位置（left/top）由 signal 直接写入 style，不参与过渡，避免位置抖动；
 * - 定位用 fixed + 视口坐标（getBoundingClientRect），并补偿最近的
 *   transform / filter / perspective 祖先造成的 containing block 偏移，
 *   因此气泡放在面板 VNode 内（.lui-panel-move 有 transform）也能对准锚点；
 * - 水平 clamp 到 boundary（默认锚点近邻面板根），左右留边不越界；
 * - 气泡底部小尖角水平跟随锚点中心（clamp 在气泡宽度内），指向触发元素。
 *
 * 方向：tip / toast 默认在锚点上方（placement=top），仅调用方显式传 bottom
 * 的选项（如「高级」图标）在下方；两者都带同样的过渡动画。
 */

import { h, defineComponent, signal } from "@themelios/framework/core";
import type { Signal } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";

/** 气泡相对锚点的放置方向：top（默认，上方）/ bottom（下方） */
export type TipPlacement = "top" | "bottom";

/** 气泡语义：tip（hover 说明）/ toast（点击轻提示，可自动消失） */
export type TipKind = "tip" | "toast";

export interface TipProps {
  /** 深色（组件库统一主题契约；气泡固定深色视觉，此处仅透出类名状态） */
  dark?: boolean;
  /** 业务附加类名 */
  className?: string;
}

/** show() 的可选配置 */
export interface TipShowOptions {
  /** 相对锚点的方向，默认 top（tip / toast 都在上方） */
  placement?: TipPlacement;
  /** 水平 clamp 的边界容器（一般是面板根）；缺省取锚点近邻面板根 */
  boundary?: HTMLElement | null;
  /** 距面板左右内边界的最小留白，默认 8 */
  edgeGap?: number;
  /** 气泡与锚点的垂直间距，默认 6 */
  gap?: number;
  /** 自动消失时长（ms）。>0 时按 toast 自动隐藏，tip 传 0 */
  duration?: number;
  /** 语义样式类：tip / toast（仅影响视觉，不影响定位） */
  kind?: TipKind;
}

/** 对外 API（挂载后由 onTipMounted 暴露） */
export interface TipApi {
  show: (anchor: HTMLElement, text: string, options?: TipShowOptions) => void;
  hide: () => void;
}

/** 尖角尺寸（与 SCSS border 宽度一致） */
const ARROW_SIZE = 5;
/** 尖角距气泡左右边缘的最小值，避免跑出圆角 */
const ARROW_INSET = 10;

export const Tip = defineComponent<TipProps>(
  (props: TipProps, lifecycle: ComponentLifecycle) => {
    // ===== 渲染唯一数据源：全部 signal 驱动，渲染层零 DOM 操作 =====
    const textSig = signal<string>("");
    const visibleSig = signal<boolean>(false);
    const placementSig = signal<TipPlacement>("top");
    const kindSig = signal<TipKind>("tip");
    const posSig = signal<{ left: number; top: number; arrowX: number }>({
      left: 0,
      top: 0,
      arrowX: 0,
    });

    /** 气泡 DOM 引用（几何测量数据源，与控制栏 Tooltips 的 itemRefMap 同职责） */
    const bubbleRef: Signal<HTMLDivElement | null> = signal(null);

    /** 自动消失定时器 */
    let hideTimer: number | null = null;

    const clearTimer = (): void => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
    };

    /**
     * 计算 fixed 定位的原点偏移：
     * fixed 元素遇到 transform / filter / perspective 祖先时，包含块从视口
     * 变为该祖先的 padding box。面板 .lui-panel-move 带 transform，故需把
     * 视口坐标换算成相对该祖先的坐标，气泡才不会整体偏移。
     * 无此类祖先时返回 (0,0)，即视口原点。
     */
    const containingOrigin = (el: HTMLElement): { x: number; y: number } => {
      if (typeof window === "undefined") return { x: 0, y: 0 };
      let node: HTMLElement | null = el.parentElement;
      while (node) {
        const cs = window.getComputedStyle(node);
        const transformed =
          (Boolean(cs.transform) && cs.transform !== "none") ||
          (Boolean(cs.filter) && cs.filter !== "none") ||
          (Boolean(cs.perspective) && cs.perspective !== "none");
        if (transformed) {
          const rect = node.getBoundingClientRect();
          return { x: rect.left + node.clientLeft, y: rect.top + node.clientTop };
        }
        node = node.parentElement;
      }
      return { x: 0, y: 0 };
    };

    /** 隐藏气泡（不销毁 DOM，便于连续 hover 复用） */
    const hide = (): void => {
      clearTimer();
      visibleSig.value = false;
    };

    /**
     * 显示气泡：先写文本 / 方向 / 可见信号，再用气泡与锚点的实时几何计算位置，
     * 所有结果只写 signal，由渲染层精准更新 style / class。
     */
    const show = (
      anchor: HTMLElement,
      text: string,
      options: TipShowOptions = {},
    ): void => {
      if (typeof document === "undefined") return;

      const {
        placement = "top",
        boundary,
        edgeGap = 8,
        gap = 6,
        duration = 0,
        kind = "tip",
      } = options;

      clearTimer();
      textSig.value = text;
      kindSig.value = kind;
      placementSig.value = placement;
      visibleSig.value = true;

      const bubble = bubbleRef.value;
      if (!bubble) return;

      const anchorRect = anchor.getBoundingClientRect();
      // 文本刚写入，读一次强制布局，拿到真实尺寸（宽随内容、高随换行）
      const bubbleRect = bubble.getBoundingClientRect();
      const origin = containingOrigin(bubble);
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      // 视口坐标 → 定位原点坐标（减去 containing block 偏移）
      const relX = (v: number): number => v - origin.x;
      const relY = (v: number): number => v - origin.y;

      // ---- 水平：锚点中心对齐 → clamp 到面板内边界 ----
      let boundsLeft = 0;
      let boundsRight = viewportWidth;
      const boundaryEl =
        boundary ??
        anchor.closest<HTMLElement>(
          ".lui-panel-wrap, .nova-player-dm-setting-left, .nova-player-container",
        );
      if (boundaryEl) {
        const rect = boundaryEl.getBoundingClientRect();
        boundsLeft = rect.left;
        boundsRight = rect.right;
      }

      const realWidth = bubbleRect.width;
      const minLeft = relX(boundsLeft) + edgeGap;
      const maxLeft = relX(boundsRight) - edgeGap - realWidth;
      const center = relX(anchorRect.left + anchorRect.width / 2) - realWidth / 2;
      // 面板极窄（气泡比面板还宽）时取 minLeft，保证不贴左边
      const left =
        maxLeft >= minLeft
          ? Math.min(Math.max(center, minLeft), maxLeft)
          : minLeft;

      // ---- 垂直：锚点上 / 下方，视口不足翻转 ----
      const realHeight = bubbleRect.height;
      let finalPlacement = placement;
      let top =
        placement === "bottom"
          ? relY(anchorRect.bottom) + gap
          : relY(anchorRect.top) - gap - realHeight;
      const viewportTop = top + origin.y;
      const belowOverflow = viewportTop + realHeight > viewportHeight - 8;
      const aboveOverflow = viewportTop < 8;
      if (placement === "bottom" && belowOverflow && !aboveOverflow) {
        finalPlacement = "top";
        top = relY(anchorRect.top) - gap - realHeight;
      } else if (placement === "top" && aboveOverflow && !belowOverflow) {
        finalPlacement = "bottom";
        top = relY(anchorRect.bottom) + gap;
      }
      placementSig.value = finalPlacement;

      // ---- 尖角水平位置：跟随锚点中心，clamp 在气泡内（预留圆角内缩）----
      const anchorCenter = relX(anchorRect.left + anchorRect.width / 2);
      const arrowX = Math.min(
        Math.max(anchorCenter - left, ARROW_INSET + ARROW_SIZE),
        Math.max(realWidth - ARROW_INSET - ARROW_SIZE, ARROW_INSET + ARROW_SIZE),
      );

      posSig.value = {
        left: Math.floor(left),
        top: Math.floor(top),
        arrowX: Math.floor(arrowX),
      };

      if (duration > 0) {
        hideTimer = window.setTimeout(() => hide(), duration);
      }
    };

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("tipMounted", { show, hide } satisfies TipApi);
    };

    lifecycle.onBeforeDestroy = (): void => {
      clearTimer();
    };

    // 气泡常驻渲染（隐藏态由 class 控制 visibility/opacity/transform），
    // 保证 show() 首帧即可测量尺寸；与控制栏 Tooltips 同一范式。
    const renderBubble = (): VNode =>
      h(
        "div",
        {
          class: [
            "lui-tip-bubble",
            `lui-tip-${placementSig.value}`,
            {
              "lui-tip-toast": kindSig.value === "toast",
              "lui-tip-visible": visibleSig.value,
            },
          ],
          ref: bubbleRef,
          role: "tooltip",
          style: {
            left: `${posSig.value.left}px`,
            top: `${posSig.value.top}px`,
            "--lui-tip-arrow-x": `${posSig.value.arrowX}px`,
          },
        },
        h("span", { class: "lui-tip-text" }, () => textSig.value),
      );

    return h("div", { class: rootClass("tip", props, props.className) }, renderBubble());
  },
);

export default Tip;
