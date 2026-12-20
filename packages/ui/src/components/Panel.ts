/**
 * ============================================
 * Panel 横向分页面板（nano-ui: bui-panel → lui-panel）
 * ============================================
 */

import { h, defineComponent, For, signal } from "@themelios/framework/core";
import type { ReadonlySignal } from "@themelios/framework/core";
import type { ComponentLifecycle, VNodeChild } from "@themelios/framework/types";
import { rootClass } from "../shared";

export interface PanelPage {
  width: number;
  height: number;
}

/**
 * 页面尺寸来源：值数组 / getter / Signal（与 For 的 each 三形态一致）
 *
 * - 值数组：静态尺寸（原有行为）；
 * - getter：每次读取重新计算，内部访问的 Signal 变化时自动更新；
 * - Signal：`pages.value` 变化时自动更新。
 */
export type PanelPagesSource =
  | readonly PanelPage[]
  | ReadonlySignal<readonly PanelPage[]>
  | (() => readonly PanelPage[]);

export interface PanelProps {
  /** 页面尺寸列表（值数组 / getter / Signal） */
  pages?: PanelPagesSource;
  /** 当前页（初始值；后续翻页用 onPanelMounted 暴露的 setValue） */
  value?: number;
  /** move 总宽度（缺省按 pages 求和） */
  totalWidth?: number;
  /** 深色 */
  dark?: boolean;
  /** 业务附加类名（可选；组件库不感知业务语义） */
  className?: string;
  /** 页切换回调 */
  onChange?: (index: number) => void;
  /**
   * 每页内容：按页序号渲染进对应 `lui-panel-item`
   * （`h(Panel, { pages }, 第 1 页内容, 第 2 页内容)`；不传时保持空盒子行为）
   */
  children?: VNodeChild[];
}

export interface PanelApi {
  setValue: (index: number) => void;
  getValue: () => number;
}

/** 读取页尺寸来源：Signal / getter / 值 三形态统一成 getter */
const toPagesGetter = (
  source: PanelPagesSource | undefined,
): (() => readonly PanelPage[]) => {
  if (typeof source === "function") {
    return source as () => readonly PanelPage[];
  }
  if (source && typeof source === "object" && "value" in source) {
    return () => (source as ReadonlySignal<readonly PanelPage[]>).value ?? [];
  }
  const staticPages = (source as readonly PanelPage[] | undefined) ?? [];
  return () => staticPages;
};

export const Panel = defineComponent<PanelProps>(
  (props: PanelProps, lifecycle: ComponentLifecycle) => {
    const pagesGetter = toPagesGetter(props.pages);
    const current = signal<number>(props.value ?? 0);

    /** 当前页尺寸列表（在 effect / 响应式表达式中调用可建立依赖） */
    const readPages = (): readonly PanelPage[] => pagesGetter();

    const offset = (): number =>
      readPages()
        .slice(0, current.value)
        .reduce((sum, page) => sum + page.width, 0);

    const totalWidth = (): number =>
      props.totalWidth ??
      readPages().reduce((sum, page) => sum + page.width, 0);

    const setValue = (index: number): void => {
      const length = readPages().length;
      current.value = Math.max(0, Math.min(length - 1, index));
      props.onChange?.(current.value);
    };

    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("panelMounted", {
        setValue,
        getValue: () => current.value,
      } satisfies PanelApi);
    };

    /** 当前页尺寸：在 attr getter 中读取 current/pages，切页或尺寸源变化时随响应式更新 */
    const activePage = (): PanelPage =>
      readPages()[current.value] ?? { width: 0, height: 0 };

    /** 取第 index 页内容（无 children 时为 null，保持原空盒子行为） */
    const pageChild = (index: number): VNodeChild | null =>
      props.children?.[index] ?? null;

    return h(
      "div",
      {
        class: [
          // 深色主题类由 rootClass 按 dark 属性输出，业务不再手写 lui-dark
          ...rootClass("panel", props),
          ...(props.className ? [props.className] : []),
        ],
      },
      h(
        "div",
        { class: "lui-area" },
        h(
          "div",
          {
            class: "lui-panel-wrap",
            style: {
              width: `${activePage().width}px`,
              height: `${activePage().height}px`,
            },
          },
          h(
            "div",
            {
              class: "lui-panel-move",
              style: {
                width: `${totalWidth()}px`,
                transform: `translateX(${-offset()}px)`,
              },
            },
            h(For, {
              each: readPages,
              key: (_page: PanelPage, index: number) => index,
              render: (page: PanelPage, index: number) =>
                h(
                  "div",
                  {
                    class: [
                      "lui-panel-item",
                      { "lui-panel-item-active": index === current.value },
                    ],
                    // 尺寸实时读分页源：For 对已存在的 key 不会重渲染，
                    // 若沿用首次渲染的 page 快照，页高后到时容器尺寸会滞留（顶部留白/底部溢出）
                    style: {
                      width: `${(readPages()[index] ?? page).width}px`,
                      height: `${(readPages()[index] ?? page).height}px`,
                    },
                  },
                  pageChild(index),
                ),
            }),
          ),
        ),
      ),
    );
  },
);

export default Panel;
