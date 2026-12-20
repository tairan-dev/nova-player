/**
 * ============================================
 * LongList 长列表（nano-ui: bui-long-list）
 * ============================================
 * 两种滚动模式：
 * - 常规（virtual=false）：原生 overflow 滚动，全量渲染
 * - 虚拟（virtual=true）：固定行高 + 自绘滚动条，组件内部维护滚动偏移与
 *   窗口槽位；超过 virtualThreshold 时只渲染窗口行（槽位 DOM 复用），
 *   未超过时全量渲染但滚动仍走容器 transform（与源组件行为一致）
 */

import { h, defineComponent, For, onEffect, signal, useTemplateRef } from "@themelios/framework/core";
import type { ComponentLifecycle, VNode } from "@themelios/framework/types";
import { rootClass } from "../shared";

/** 行渲染上下文 */
export interface LongListRow {
  /** 固定槽位号（虚拟窗口滚动时复用同一 DOM 槽位） */
  slot: number;
  /** 当前行索引 getter（随滚动 / 数据变化响应式更新） */
  getIndex: () => number;
}

export interface LongListProps {
  /** 可视高度 */
  listHeight?: number;
  /** 单行高度 */
  itemHeight?: number;
  /** 总条数 */
  count?: number;
  /** 启用虚拟滚动（固定行高 + 自绘滚动条 + 容器位移） */
  virtual?: boolean;
  /** 超过该条数只渲染窗口槽位；未超过全量渲染（仅 virtual 模式生效） */
  virtualThreshold?: number;
  /** 窗口外额外渲染行数（仅窗口模式生效） */
  overscan?: number;
  /** 行渲染（行内容可通过 getIndex 建立响应式依赖） */
  renderItem?: (row: LongListRow) => VNode | string;
  /** 追加类名（业务样式钩子） */
  className?: string;
  /** 深色 */
  dark?: boolean;
}

export interface LongListApi {
  /** 滚动到指定行 */
  scrollTo: (index: number) => void;
  /** 回到顶部 */
  scrollToTop: () => void;
  /** 当前滚动偏移 */
  getScrollTop: () => number;
}

/** 默认虚拟窗口阈值（与源组件一致：小列表全量渲染） */
const DEFAULT_VIRTUAL_THRESHOLD = 200;
/** 默认窗口上下额外行数 */
const DEFAULT_OVERSCAN = 6;

/** 列表槽位描述 */
interface LongListSlot {
  /** 稳定 key（滚动时不变化，保证节点复用） */
  key: string;
  /** 固定槽位号 */
  slot: number;
}

export const LongList = defineComponent<LongListProps>(
  (props: LongListProps, lifecycle: ComponentLifecycle) => {
    const itemHeight = props.itemHeight ?? 20;
    const wrapRef = useTemplateRef<HTMLDivElement>(lifecycle, "wrapRef");

    // ============================================
    // 尺寸 / 数据派生
    // ============================================

    const virtualEnabled = (): boolean => props.virtual === true;
    const listHeight = (): number => props.listHeight ?? 300;
    const count = (): number => Math.max(0, props.count ?? 0);
    const contentHeight = (): number => count() * itemHeight;
    const overscan = (): number => Math.max(0, props.overscan ?? DEFAULT_OVERSCAN);

    /** 是否只渲染窗口槽位 */
    const windowed = (): boolean =>
      virtualEnabled() &&
      count() > (props.virtualThreshold ?? DEFAULT_VIRTUAL_THRESHOLD);

    // ============================================
    // 滚动状态（虚拟模式）
    // ============================================

    /** 列表滚动偏移 */
    const scrollTop = signal<number>(0);
    /** 虚拟窗口起始行（按整行步进更新） */
    const windowStart = signal<number>(0);
    /** 是否正在拖拽滚动条 */
    const dragging = signal<boolean>(false);

    const maxScroll = (): number => Math.max(0, contentHeight() - listHeight());

    const clampScroll = (value: number): number =>
      Math.max(0, Math.min(maxScroll(), value));

    /** 可视行数（含半行余量） */
    const visibleRowCount = (): number =>
      Math.ceil(listHeight() / itemHeight) + 1;

    /** 窗口槽位数（固定长度 → For 不随滚动增删节点） */
    const slotCount = (): number => visibleRowCount() + overscan() * 2;

    /** 窗口起始行上限（保证末尾槽位尽量填满） */
    const maxWindowStart = (): number =>
      Math.max(0, count() - slotCount());

    /**
     * 应用滚动位置
     *
     * 像素偏移驱动容器 transform，窗口起点驱动行内容；窗口只在跨行时变化，
     * 滚动过程中槽位 DOM 不重建。
     */
    const applyScroll = (next: number): void => {
      const clamped = clampScroll(next);
      if (scrollTop.value !== clamped) scrollTop.value = clamped;
      const start = Math.min(
        maxWindowStart(),
        Math.max(0, Math.floor(clamped / itemHeight) - overscan()),
      );
      if (windowStart.value !== start) windowStart.value = start;
    };

    /** 列表滚轮（虚拟模式内部接管；常规模式交还原生滚动） */
    const handleWheel = (event: WheelEvent): void => {
      if (!virtualEnabled() || maxScroll() <= 0) return;
      event.preventDefault();
      applyScroll(scrollTop.value + event.deltaY);
    };

    // ============================================
    // 自绘滚动条
    // ============================================

    const needScrollbar = (): boolean =>
      virtualEnabled() && contentHeight() > listHeight() && listHeight() > 0;

    const thumbHeight = (): number => {
      const viewport = listHeight();
      const content = contentHeight();
      if (viewport <= 0 || content <= viewport) return viewport;
      return Math.max(20, Math.min(viewport, (viewport * viewport) / content));
    };

    const maxThumbTop = (): number =>
      Math.max(0, listHeight() - thumbHeight());

    const thumbTop = (): number =>
      maxScroll() > 0 ? (scrollTop.value / maxScroll()) * maxThumbTop() : 0;

    let scrollbarEl: HTMLDivElement | null = null;
    let thumbEl: HTMLDivElement | null = null;
    let dragStartY = 0;
    let dragStartTop = 0;

    const handleTrackDown = (event: PointerEvent): void => {
      if (
        scrollbarEl === null ||
        event.target === thumbEl ||
        maxScroll() <= 0
      ) {
        return;
      }
      const rect = scrollbarEl.getBoundingClientRect();
      const nextThumbTop = event.clientY - rect.top - thumbHeight() / 2;
      const ratio = maxThumbTop() > 0 ? nextThumbTop / maxThumbTop() : 0;
      applyScroll(ratio * maxScroll());
    };

    const handleThumbDown = (event: PointerEvent): void => {
      event.stopPropagation();
      if (thumbEl === null || maxScroll() <= 0) return;
      dragStartY = event.clientY;
      dragStartTop = thumbTop();
      dragging.value = true;
      thumbEl.setPointerCapture(event.pointerId);
    };

    const handleThumbMove = (event: PointerEvent): void => {
      if (!dragging.value || thumbEl === null) return;
      const nextThumbTop = Math.max(
        0,
        Math.min(maxThumbTop(), dragStartTop + event.clientY - dragStartY),
      );
      const ratio = maxThumbTop() > 0 ? nextThumbTop / maxThumbTop() : 0;
      applyScroll(ratio * maxScroll());
    };

    const handleThumbUp = (event: PointerEvent): void => {
      if (!dragging.value) return;
      if (thumbEl !== null && thumbEl.hasPointerCapture(event.pointerId)) {
        thumbEl.releasePointerCapture(event.pointerId);
      }
      dragging.value = false;
    };

    // ============================================
    // 行槽位 / 样式
    // ============================================

    /** 行索引 getter：窗口模式随滚动更新，全量模式固定为槽位号 */
    const rowIndexGetter = (slot: number): (() => number) => (): number =>
      windowed() ? windowStart.value + slot : slot;

    /** 行描述：窗口模式为固定槽位（不超过剩余行数），全量模式为全部索引 */
    const rows = (): readonly LongListSlot[] => {
      if (windowed()) {
        const available = Math.max(0, count() - windowStart.value);
        const length = Math.min(slotCount(), available);
        return Array.from({ length }, (_, slot) => ({
          key: `slot-${slot}`,
          slot,
        }));
      }
      return Array.from({ length: count() }, (_, index) => ({
        key: `row-${index}`,
        slot: index,
      }));
    };

    const rowStyle = (slot: number): Record<string, string> => {
      const style: Record<string, string> = { height: `${itemHeight}px` };
      if (windowed()) style.top = `${slot * itemHeight}px`;
      return style;
    };

    const listStyle = (): string => {
      if (!virtualEnabled()) return `height: ${contentHeight()}px;`;
      const offset = scrollTop.value - windowStart.value * itemHeight;
      return (
        `height: ${contentHeight()}px; ` +
        `transform: translate(0px, ${-offset}px) translateZ(0px);`
      );
    };

    // ============================================
    // 命令式 API
    // ============================================

    const scrollTo = (index: number): void => {
      if (virtualEnabled()) {
        applyScroll(index * itemHeight);
        return;
      }
      const el = wrapRef.value;
      if (el) el.scrollTop = index * itemHeight;
    };

    const scrollToTop = (): void => scrollTo(0);

    const getScrollTop = (): number =>
      virtualEnabled() ? scrollTop.value : (wrapRef.value?.scrollTop ?? 0);

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("longListMounted", {
        scrollTo,
        scrollToTop,
        getScrollTop,
      } satisfies LongListApi);
    };

    /** 尺寸 / 数据变化后夹紧滚动偏移与窗口起点 */
    onEffect(lifecycle, () => {
      if (!virtualEnabled()) return;
      applyScroll(scrollTop.peek());
    });

    return h(
      "div",
      { class: rootClass("long-list", props, props.className) },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          {
            class: "lui-long-list-wrap",
            style: {
              height: `${listHeight()}px`,
              overflow: "hidden",
              overflowY: virtualEnabled() ? "hidden" : "auto",
            },
            onWheel: handleWheel,
            ref: "wrapRef",
          },
          h(
            "ul",
            {
              class: [
                "lui-long-list-list",
                { "lui-long-list-virtual": windowed() },
              ],
              style: listStyle(),
            },
            h(For, {
              each: rows,
              key: (row: LongListSlot): string => row.key,
              render: (row: LongListSlot): VNode => {
                const getIndex = rowIndexGetter(row.slot);
                return h(
                  "li",
                  {
                    class: "lui-long-list-item",
                    "data-index": getIndex(),
                    style: rowStyle(row.slot),
                  },
                  props.renderItem?.({ slot: row.slot, getIndex }) ?? "",
                );
              },
            }),
          ),
          h(
            "div",
            {
              class: [
                "lui-long-list-scrollbar",
                { "lui-long-list-scrollbar-dragging": dragging.value },
              ],
              style: { display: needScrollbar() ? "block" : "none" },
              onPointerDown: handleTrackDown,
              ref: (el: unknown): void => {
                if (!(el instanceof HTMLDivElement)) return;
                scrollbarEl = el;
              },
            },
            h("div", {
              class: "lui-long-list-thumb",
              onPointerDown: handleThumbDown,
              onPointerMove: handleThumbMove,
              onPointerUp: handleThumbUp,
              onPointerCancel: handleThumbUp,
              ref: (el: unknown): void => {
                if (!(el instanceof HTMLDivElement)) return;
                thumbEl = el;
              },
              style: {
                height: `${thumbHeight()}px`,
                transform: `translateY(${thumbTop()}px) translateZ(0px)`,
              },
            }),
          ),
        ),
      ),
    );
  },
);

export default LongList;