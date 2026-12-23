/**
 * ============================================
 * 弹幕设置面板组件 (DmSetting)
 * ============================================
 * 本组件从 `.lui-area` 起渲染左右两块：
 *   左：按类型过滤 / 弹幕随屏幕缩放·防挡字幕·智能防挡弹幕 / 屏蔽词 /
 *       显示区域·不透明度·弹幕字号·弹幕速度 / 高级设置
 *   右：更多弹幕设置（返回）/ 速度同步 / 弹幕字体 / 粗体 / 描边类型 / 恢复默认设置
 */

import { h, defineComponent, useContext, signal, For, Fragment, t } from '@themelios/framework/core';
import type { VNode } from "@themelios/framework/types";
import { isBrowser } from '@themelios/framework/utils';
import {
  Checkbox as LuiCheckbox,
  Panel as LuiPanel,
  Progress as LuiProgress,
  Radio as LuiRadio,
  Select as LuiSelect,
  Button as LuiButton,
  SvgIcon,
  Tip as LuiTip,
} from "@themelios/ui";
import type { TipApi } from "@themelios/ui";
import { ArrowLeft, ArrowRight } from "./icons";
import { StateContext, PlayerStateKeyEnum } from "nova-video-player";
import type { PlayerStateMap } from "nova-video-player";
import type { TypedStateManager } from "@themelios/framework/core/state";

/** 弹幕速度滑杆值（0-100）到速度倍率的映射：0 → 0.5，50 → 1.0，100 → 1.5 */
const speedSliderToMultiplier = (value: number): number => 0.5 + value / 100;

/**
 * 弹幕字体下拉项
 * label 存 i18n key（字体名为专有名词，en-US 语言包保留同样文字），
 * 渲染时经 t() 取文案，避免模块加载期 t() 在 initI18n 之前执行取错语言
 */
const FONT_FAMILIES: Array<{ label: string; value: string }> = [
  {
    label: "player.ui.dmsetting.font.simhei",
    value: "SimHei, 'Microsoft JhengHei'",
  },
  { label: "player.ui.dmsetting.font.simsun", value: "SimSun" },
  { label: "player.ui.dmsetting.font.newsimsun", value: "NSimSun" },
  { label: "player.ui.dmsetting.font.fangsong", value: "FangSong" },
  { label: "player.ui.dmsetting.font.msyh", value: "'Microsoft YaHei'" },
  {
    label: "player.ui.dmsetting.font.msyh_light",
    value: "'Microsoft Yahei UI Light'",
  },
  {
    label: "player.ui.dmsetting.font.noto_demi",
    value: "'Noto Sans CJK SC DemiLight'",
  },
  {
    label: "player.ui.dmsetting.font.noto_regular",
    value: "'Noto Sans CJK SC Regular'",
  },
];

export interface DmSettingProps {
  /**
   * 点击「屏蔽词」入口：展开弹幕列表并切到「屏蔽设定」页
   *
   * 由插件接线（列表视图在插件侧挂载），未接线时点击不产生副作用。
   */
  onOpenBlockWord?: () => void;
}

export interface DmSettingApi {
  setOpacity: (value: number) => void;
  setArea: (value: number) => void;
  setFontsize: (value: number) => void;
  setSpeed: (value: number) => void;
  resetPage: () => void;
}

export type DmSettingEvents = {
  dmSettingMounted: DmSettingApi;
};

/** 显示区域滑杆的档位标记 */
const AREA_MARKS = [
  { value: 0, name: "0%" },
  { value: 25, name: "25%" },
  { value: 50, name: "50%" },
  { value: 75, name: "75%" },
  { value: 100, name: "100%" },
];

/** 第一页（弹幕设置主面板）尺寸，px */
const DM_PAGE_MAIN = { width: 320, height: 322 };
/** 第二页（更多弹幕设置）尺寸，px */
const DM_PAGE_MORE = { width: 266, height: 250 };

/**
 * 弹幕速度滑杆的档位标记
 * 工厂函数：t() 需在组件实例化（initI18n 之后）调用，模块加载期调用会取错语言
 */
const getSpeedMarks = (): Array<{ value: number; name: string }> => [
  { value: 0, name: t("player.ui.dmsetting.speed.slowest") },
  { value: 25, name: t("player.ui.dmsetting.speed.slower") },
  { value: 50, name: t("player.ui.dmsetting.speed.medium") },
  { value: 75, name: t("player.ui.dmsetting.speed.faster") },
  { value: 100, name: t("player.ui.dmsetting.speed.fastest") },
];

/**
 * 按类型过滤项（label 存 i18n key，渲染时经 t() 取文案）
 */
const FILTER_TYPES: Array<{ type: string; labelKey: string }> = [
  { type: "typeScroll", labelKey: "player.ui.dmsetting.filter.scroll" },
  { type: "typeTopBottom", labelKey: "player.ui.dmsetting.filter.fix" },
  { type: "typeColor", labelKey: "player.ui.dmsetting.filter.color" },
  { type: "typeSpecial", labelKey: "player.ui.dmsetting.filter.advanced" },
];

/** 描边类型选项（label 存 i18n key，渲染时经 t() 取文案） */
const STROKE_TYPES = [
  "player.ui.dmsetting.stroke.heavy",
  "player.ui.dmsetting.stroke.outline",
  "player.ui.dmsetting.stroke.projection",
];

/** 按类型过滤的四个图标路径（来自参考 DOM 的 svg path） */
const FILTER_ICONS: Record<string, string[]> = {
  typeScroll: [
    "M23 3H5a4 4 0 0 0-4 4v14a4 4 0 0 0 4 4h18a4 4 0 0 0 4-4V7a4 4 0 0 0-4-4zM11 9h6a1 1 0 0 1 0 2h-6a1 1 0 0 1 0-2zm-3 2H6V9h2v2zm4 4h-2v-2h2v2zm9 0h-6a1 1 0 0 1 0-2h6a1 1 0 0 1 0 2z",
  ],
  typeTopBottom: [
    "M23 3H5a4 4 0 0 0-4 4v14a4 4 0 0 0 4 4h18a4 4 0 0 0 4-4V7a4 4 0 0 0-4-4zM9 9H7V7h2v2zm4 0h-2V7h2v2zm4 0h-2V7h2v2zm4 0h-2V7h2v2z",
  ],
  typeColor: [
    "M17.365 11.118c0-.612-.535-1.147-1.147-1.147s-1.147.535-1.147 1.147c0 .611.535 1.147 1.147 1.147s1.147-.536 1.147-1.147zM12.93 9.665c-.764 0-1.376.611-1.376 1.3 0 .689.612 1.301 1.376 1.301s1.376-.612 1.376-1.301-.612-1.3-1.376-1.3zM9.794 11.883c-.764 0-1.376.612-1.376 1.3 0 .689.612 1.3 1.376 1.3s1.376-.611 1.376-1.3c.001-.688-.611-1.3-1.376-1.3zM10.023 15.171c-.612 0-1.147.536-1.147 1.148 0 .611.535 1.146 1.147 1.146s1.147-.535 1.147-1.146c.001-.612-.535-1.148-1.147-1.148zM17.823 12.953c-.611 0-1.147.535-1.147 1.147s.536 1.147 1.147 1.147c.612 0 1.148-.535 1.148-1.147s-.536-1.147-1.148-1.147z",
    "M23.177 3H4.824C2.683 3 1 4.833 1 7.167v13.665C1 23.167 2.683 25 4.824 25h18.353C25.318 25 27 23.167 27 20.833V7.167C27 4.833 25.318 3 23.177 3zm-3.442 13.624c-1.987.612-4.129-.154-5.046.764-.918.918 1.529 1.606 0 2.219-1.988.84-7.341-.535-8.182-4.053-.841-3.441 2.905-6.5 5.888-7.035 2.906-.535 6.041.841 8.181 2.982 2.065 2.141.765 4.74-.841 5.123z",
  ],
  typeSpecial: [
    "M23 3H5a4 4 0 0 0-4 4v14a4 4 0 0 0 4 4h18a4 4 0 0 0 4-4V7a4 4 0 0 0-4-4zM7.849 11.669l.447-.828.492.782.894.184-.536.736.134.966-.85-.321-.804.414.045-.967L7 11.946l.849-.277zm3.352 7.101-1.43-.506L8.43 19v-1.565L7.357 16.33l1.43-.506.67-1.381.894 1.289 1.475.23-.894 1.289.269 1.519zm7.95-3.9-2.816-.69-2.458 1.565-.223-2.946-2.145-1.933 2.637-1.151L15.263 7l1.877 2.255 2.86.23-1.52 2.531.671 2.854z",
  ],
};

export const DmSetting = defineComponent<DmSettingProps, DmSettingEvents>(
  (props, lifecycle) => {
    const stateMgr = useContext<TypedStateManager<PlayerStateMap> | null>(
      StateContext,
    );

    /**
     * 面板浮层提示 API：防挡字幕 checkbox / 高级图标的 hover tip、
     * 同步屏蔽列表的按钮 toast 共用一个 <LuiTip> 组件（同时只显示一条）。
     * 挂载后回填，随本面板一起挂载 / 销毁，无全局单例、无挂 body。
     */
    let tipApi: TipApi | null = null;

    /**
     * 响应式信号：当前页下标（0 弹幕设置主面板 / 1 更多弹幕设置）
     * 一站式驱动翻页三联动（替代旧的 switchPanelPage 命令式工具与 pageBox 量测回退）：
     *   - 页签 lui-panel-item-active 类（响应式 class）
     *   - 面板根 .lui-area 与外框 .lui-panel-wrap 的宽高跟随当前页（响应式 style，
     *     对应旧 resizeArea 语义，过渡由 CSS transition 承担）
     *   - .lui-panel-move 的 translateX 位移（响应式 style）
     */
    const pageIndexSignal = signal<number>(0);

    /** 组件库 Panel 挂载后暴露的翻页 API（点击时直接调用，不依赖 effect 订阅时序） */
    let panelApi: { setValue: (index: number) => void } | null = null;

    const sliderApis: {
      area?: (value: number) => void;
      opacity?: (value: number) => void;
      fontsize?: (value: number) => void;
      speed?: (value: number) => void;
    } = {};

    /**
     * 响应式信号：描边类型选中项（存 i18n key，与选项 label 比较互斥高亮）
     * 组件库 Radio（button 样式）内部维护选中态，这里只保留初值来源
     */
    const strokeTypeSignal = signal<string>("player.ui.dmsetting.stroke.heavy");

    const handleAreaChange = (value: number): void => {
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_AREA, value);
    };

    const handleOpacityChange = (value: number): void => {
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_OPACITY, value / 100);
    };

    const handleFontsizeChange = (value: number): void => {
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_FONT_SIZE, value);
    };

    const handleSpeedChange = (value: number): void => {
      stateMgr?.set(
        PlayerStateKeyEnum.DANMAKU_SPEED,
        speedSliderToMultiplier(value),
      );
    };

    const handleScaleChange = (checked: boolean): void => {
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_SCALE_WITH_SCREEN, checked);
    };

    /**
     * 智能防挡开关：写运行时状态键（持久化经 VideoPlayer 订阅落库，
     * DanmakuPlugin 订阅后懒加载防挡运行时——外部 provider 或本地
     * MediaPipe 语义分割 Worker，用户未开启不下载模型）
     */
    const handleMaskChange = (checked: boolean): void => {
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_MASK_ENABLED, checked);
    };
    const filterSelectedSignal = signal<Set<string>>(new Set());

    /**
     * 按类型过滤项点击：写信号切换选中态（DOM 类名自动同步）
     * @param type - 过滤类型标识
     */
    const toggleFilterType = (type: string): void => {
      const next = new Set(filterSelectedSignal.value);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      filterSelectedSignal.value = next;
    };

    /**
     * 左右面板切换（Panel 自带机制）
     * 写页码信号记录状态；直接调用 onPanelMounted 拿到的 setValue 翻页
     * @param show - true 显示右侧「更多弹幕设置」
     */
    const toggleRight = (show: boolean): void => {
      const next = show ? 1 : 0;
      pageIndexSignal.value = next;
      panelApi?.setValue(next);
    };

    /** 复位到第一页（面板关闭时调用，下次打开即第一页） */
    const resetPage = (): void => {
      toggleRight(false);
    };

    const handleReset = (): void => {
      sliderApis.area?.(50);
      sliderApis.opacity?.(100);
      sliderApis.fontsize?.(50);
      sliderApis.speed?.(50);
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_AREA, 50);
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_OPACITY, 1);
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_FONT_SIZE, 50);
      stateMgr?.set(PlayerStateKeyEnum.DANMAKU_SPEED, 1);
    };

    /** 渲染「按类型过滤」的四个图标项（列表渲染统一走 For） */
    const renderFilterTypes = (): VNode =>
      h(For, {
        each: () => FILTER_TYPES,
        key: (item: unknown) =>
          typeof item === "object" && item !== null && "type" in item
            ? String((item as { type: string }).type)
            : "",
        render: (item: unknown) => {
          if (
            typeof item !== "object" ||
            item === null ||
            !("type" in item) ||
            !("labelKey" in item)
          ) {
            return h("div", {});
          }
          const filter = item as { type: string; labelKey: string };
          return h(
            "div",
            {
              // 选中态类名由 filterSelectedSignal 响应式驱动（__reactiveAttrs + normalizeClass）
              class: [
                "nova-player-block-filter-type",
                `nova-player-block-${filter.type}`,
                {
                  "nova-player-block-filter-type-selected":
                    filterSelectedSignal.value.has(filter.type),
                },
              ],
              "data-type": filter.type,
              onClick: () => toggleFilterType(filter.type),
            },
            h(
              "span",
              { class: "nova-player-block-filter-image" },
              h(
                "svg",
                {
                  xmlns: "http://www.w3.org/2000/svg",
                  "xml:space": "preserve",
                  "data-pointer": "none",
                  style: "enable-background:new 0 0 28 28",
                  viewBox: "0 0 28 28",
                },
                // 过滤图标路径是静态常量：列表渲染统一走 For
                h(For, {
                  each: () => FILTER_ICONS[filter.type] ?? [],
                  key: (path: unknown) => String(path),
                  render: (path: unknown) =>
                    h("path", { d: String(path) }),
                }),
              ),
            ),
            h(
              "span",
              { class: "nova-player-block-filter-label" },
              h("span", {}, t(filter.labelKey)),
              ...(filter.type === "typeSpecial"
                ? [
                  h(
                    "span",
                    {
                      class: "nova-player-block-advanced-more",
                      // 高级图标 hover 提示（说明特殊颜色/运动形式弹幕），tip 向下；
                      // 事件绑在图标自身，浮层 clamp 到弹幕设置面板并留边
                      onMouseenter: (event: MouseEvent): void => {
                        const anchor = event.currentTarget;
                        if (!(anchor instanceof HTMLElement)) return;
                        // 唯一保留向下的场景：用户特别强调的「高级」图标
                        tipApi?.show(
                          anchor,
                          t("player.ui.tooltip.special_more"),
                          { placement: "bottom", boundary: floaterBoundary(anchor) },
                        );
                      },
                      onMouseleave: (): void => tipApi?.hide(),
                    },
                    h(
                      "svg",
                      {
                        xmlns: "http://www.w3.org/2000/svg",
                        fill: "none",
                        "data-pointer": "none",
                        viewBox: "0 0 14 14",
                      },
                      h("path", {
                        fill: "#9499A0",
                        d: "M7 2.041a4.958 4.958 0 1 0 0 9.917A4.958 4.958 0 0 0 7 2.04ZM1.167 7a5.833 5.833 0 1 1 11.666 0A5.833 5.833 0 0 1 1.166 7Z",
                      }),
                      h("path", {
                        fill: "#9499A0",
                        d: "M7.51 9.296a.51.51 0 1 1-1.02 0 .51.51 0 0 1 1.02 0ZM7 5.177a.73.73 0 0 0-.729.729.437.437 0 1 1-.875 0 1.604 1.604 0 0 1 3.208 0 1.5 1.5 0 0 1-.36.991c-.096.118-.202.22-.297.307l-.081.074c-.067.061-.127.116-.187.177-.147.146-.199.25-.22.31a.5.5 0 0 0-.021.182.437.437 0 1 1-.875 0c0-.118.006-.284.07-.469.071-.206.204-.42.427-.642a6.966 6.966 0 0 1 .293-.274c.089-.083.159-.151.216-.22a.629.629 0 0 0 .16-.436.73.73 0 0 0-.729-.73Z",
                      }),
                    ),
                  ),
                ]
                : []),
            ),
          );
        },
      });

    /**
     * 弹幕密度选项（参考 DOM 中隐藏，初始选中 normal）
     * 以类型注解替代 as 断言；t() 在 setup 顶层调用安全
     * （initI18n 在组件 setup 之前执行）
     */
    const densityOptions: Array<{
      density: string;
      label: string;
      active?: boolean;
    }> = [
        {
          density: "normal",
          label: t("player.ui.dmsetting.density.normal"),
          active: true,
        },
        { density: "more", label: t("player.ui.dmsetting.density.more") },
        { density: "most", label: t("player.ui.dmsetting.density.overlap") },
      ];

    /**
     * 响应式信号：弹幕密度选中值（互斥单选，纯本地视觉状态）
     * 初值取 densityOptions 中标记 active 的项，
     * 驱动各密度项的 active 类（__reactiveAttrs），
     * 替代旧的 handleDensityClick 内 querySelectorAll + classList 命令式互斥
     */
    const densityValueSignal = signal<string>(
      densityOptions.find((option) => option.active === true)?.density ??
      "normal",
    );

    /**
     * 弹幕密度项点击：写信号即可（组内互斥由响应式系统自动同步）
     * @param density - 密度标识
     */
    const handleDensityPick = (density: string): void => {
      densityValueSignal.value = density;
    };

    /** 滑杆拖拽清理函数（组件销毁时统一移除 document 监听） */
    const sliderCleanups: Array<() => void> = [];

    /**
     * 渲染一个滑杆行（标题 + 内容占位 + 组件库 Progress 三件套 + 数值文本）
     *
     * 组件库没有「可拖拽的进度条」组件：渲染完全交给 @themelios/ui Progress
     * （DOM/样式/档位点/数值文本均为组件库输出），播放器只在外层业务包装上
     * 附加拖拽/点击换算（合成逻辑属业务，不属于组件库）。
     */
    const renderSliderRow = (
      cls: string,
      title: string,
      options: {
        value: number;
        step?: number;
        marks?: Array<{ value: number; name: string }>;
        onChange: (value: number) => void;
        onMounted: (api: { setValue: (value: number) => void }) => void;
      },
    ): VNode => {
      /** 组件库 Progress 挂载后暴露的 API */
      let progressApi: { setValue: (value: number) => void } | null = null;
      /** 拖拽宿主元素（拖拽几何量测用，属命令式读取场景） */
      let dragHost: HTMLElement | null = null;
      let dragging = false;

      /** 档位吸附：有档位时吸附最近档位，有步长时按步长取整（与旧行为一致） */
      const snap = (value: number): number => {
        if (options.marks && options.marks.length > 0) {
          let nearest = options.marks[0]?.value ?? 0;
          let minDist = Math.abs(value - nearest);
          for (const mark of options.marks) {
            const dist = Math.abs(value - mark.value);
            if (dist < minDist) {
              minDist = dist;
              nearest = mark.value;
            }
          }
          return nearest;
        }
        if (options.step !== undefined && options.step !== 1) {
          return Math.min(
            100,
            Math.max(0, Math.round(value / options.step) * options.step),
          );
        }
        return value;
      };

      /** 把鼠标 X 换算成 0-100 并写入组件库 Progress（组件库 API 只同步显示，回写状态走业务回调） */
      const applyFromClientX = (element: HTMLElement, clientX: number): void => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const next = snap(ratio * 100);
        progressApi?.setValue(next);
        options.onChange(next);
      };

      const handleMove = (event: MouseEvent): void => {
        if (!dragging || !dragHost) return;
        applyFromClientX(dragHost, event.clientX);
      };

      const handleUp = (): void => {
        dragging = false;
        dragHost = null;
        document.removeEventListener("mousemove", handleMove);
        document.removeEventListener("mouseup", handleUp);
      };

      const handleDown = (event: MouseEvent): void => {
        const element = event.currentTarget;
        if (!(element instanceof HTMLElement) || !isBrowser()) return;
        dragging = true;
        dragHost = element;
        applyFromClientX(element, event.clientX);
        document.addEventListener("mousemove", handleMove);
        document.addEventListener("mouseup", handleUp);
      };

      sliderCleanups.push(() => {
        document.removeEventListener("mousemove", handleMove);
        document.removeEventListener("mouseup", handleUp);
      });

      return h(
        "div",
        { class: cls },
        h("div", { class: `${cls}-title` }, title),
        // h(
        //   "div",
        //   { class: `${cls}-content` },
        //   h("div", {
        //     class: `nova-player-dm-setting-slider-hint-${cls.split("-").pop()}`,
        //   }),
        // ),
        h(
          "div",
          {
            class: "nova-player-dm-setting-slider",
            onMouseDown: handleDown,
          },
          h(LuiProgress, {
            value: options.value,
            // 档位名称随 steps 传入：数值文本命中档位时显示名称（如 慢/中/快）
            steps: options.marks ?? null,
            // 数值文本由组件库 Progress 输出（valWidth 传入即显示）
            valWidth: 60,
            onProgressMounted: (api: { setValue: (value: number) => void }) => {
              progressApi = api;
              options.onMounted(api);
            },
          }),
        ),
      );
    };

    lifecycle.onMounted = (): void => {
      if (stateMgr) {
        const area = stateMgr.get(PlayerStateKeyEnum.DANMAKU_AREA) ?? 75;
        const opacity =
          (stateMgr.get(PlayerStateKeyEnum.DANMAKU_OPACITY) ?? 1) * 100;
        const fontsize =
          stateMgr.get(PlayerStateKeyEnum.DANMAKU_FONT_SIZE) ?? 50;
        const speed =
          ((stateMgr.get(PlayerStateKeyEnum.DANMAKU_SPEED) ?? 1) - 0.5) * 100;
        sliderApis.area?.(area);
        sliderApis.opacity?.(opacity);
        sliderApis.fontsize?.(fontsize);
        sliderApis.speed?.(speed);
      }
      lifecycle.emit?.("dmSettingMounted", {
        setOpacity: (value: number): void => sliderApis.opacity?.(value),
        setArea: (value: number): void => sliderApis.area?.(value),
        setFontsize: (value: number): void => sliderApis.fontsize?.(value),
        setSpeed: (value: number): void => sliderApis.speed?.(value),
        resetPage,
      } satisfies DmSettingApi);
    };

    /** 销毁前移除滑杆拖拽的 document 级监听（Tip 随组件树自动清理） */
    lifecycle.onBeforeDestroy = (): void => {
      for (const cleanup of sliderCleanups) cleanup();
    };

    /**
     * 取浮层 clamp 边界：优先弹幕设置面板根，退回左侧内容区。
     * 两者都基于触发元素的近邻容器，不跨组件查询。
     */
    const floaterBoundary = (anchor: HTMLElement): HTMLElement | null =>
      anchor.closest<HTMLElement>(
        ".lui-panel-wrap, .nova-player-dm-setting-left",
      );

    return h(
      Fragment,
      null,
      h(LuiPanel, {
        // 固定深色面板：由组件库 Panel 按 dark 属性输出主题类
        dark: true,
        pages: () => [DM_PAGE_MAIN, DM_PAGE_MORE],
        value: 0,
        // 按 Panel 自带机制翻页：挂载后取 setValue，点击时直接调用
        onPanelMounted: (api: { setValue: (index: number) => void }) => {
          panelApi = api;
        },
      },
      // ===== 左：弹幕设置主面板 =====
      h(
        "div",
        { class: "nova-player-dm-setting-left" },
        // 按类型过滤
        h(
          "div",
          { class: "nova-player-dm-setting-left-block" },
          h(
            "div",
            { class: "nova-player-dm-setting-left-block-title" },
            t("player.ui.dmsetting.filter_type"),
          ),
          h(
            "div",
            { class: "nova-player-dm-setting-left-block-content" },
            renderFilterTypes(),
          ),
        ),
        // 三个复选框
        h(
          "div",
          { class: "nova-player-dm-setting-left-radio" },
          h(
            "span",
            { class: "nova-player-dm-setting-left-fs" },
            h(LuiCheckbox, {
              value:
                stateMgr?.get(
                  PlayerStateKeyEnum.DANMAKU_SCALE_WITH_SCREEN,
                ) ?? true,
              name: t("player.ui.dmsetting.scale_with_screen"),
              onChange: handleScaleChange,
            }),
          ),
          h(
            "span",
            {
              class: "nova-player-dm-setting-left-ps",
              "data-text": t("player.ui.dmsetting.reserve_area"),
              // 防挡字幕 checkbox hover 提示：说明底部保留区含义，tip 向下
              onMouseenter: (event: MouseEvent): void => {
                const anchor = event.currentTarget;
                if (!(anchor instanceof HTMLElement)) return;
                tipApi?.show(anchor, t("player.ui.tooltip.preventshade"), {
                  placement: "top",
                  boundary: floaterBoundary(anchor),
                });
              },
              onMouseleave: (): void => tipApi?.hide(),
            },
            h(LuiCheckbox, {
              name: t("player.ui.dmsetting.prevent_shade"),
            }),
          ),
          h(
            "span",
            { class: "nova-player-dm-setting-left-mask" },
            h(LuiCheckbox, {
              name: t("player.ui.dmsetting.smart_mask"),
              // 受控初值：持久化开关（构造期已读回状态键）
              value:
                stateMgr?.get(PlayerStateKeyEnum.DANMAKU_MASK_ENABLED) ??
                false,
              onChange: handleMaskChange,
            }),
          ),
        ),
        // 防挡字幕保留区示意
        h(
          "div",
          { class: "nova-player-dm-setting-left-preventshade" },
          h("span", {
            class: "nova-player-dm-setting-left-preventshade-box",
            "data-text": t("player.ui.dmsetting.reserve_area"),
            "data-position": "top-left",
          }),
        ),
        h(
          "div",
          {
            class: "nova-player-dm-setting-left-danmaku-mask",
            style: { display: "none" },
          },
          h("span", {
            class: "nova-player-dm-setting-left-danmaku-mask-box",
          }),
        ),
        // 屏蔽词（点击展开弹幕列表并切到「屏蔽设定」页）
        h(
          "div",
          { class: "nova-player-dm-setting-left-block-word" },
          h(
            "div",
            {
              class: "nova-player-dm-setting-left-block-add",
              role: "button",
              onClick: (event: MouseEvent): void => {
                event.stopPropagation();
                props.onOpenBlockWord?.();
              },
            },
            t("player.ui.dmsetting.block_words"),
          ),
          h(
            "div",
            {
              class: "nova-player-dm-setting-left-block-sync",
              role: "button",
              // 点击同步屏蔽列表：在按钮上方一点弹 toast（按钮级，非播放器全局 toast）。
              // 文案走 i18n；浮层 clamp 到弹幕设置面板，水平不贴边、不越界。
              onClick: (event: MouseEvent): void => {
                event.stopPropagation();
                const anchor = event.currentTarget;
                if (!(anchor instanceof HTMLElement)) return;
                tipApi?.show(anchor, t("player.ui.toast.sync_block_list"), {
                  placement: "top",
                  kind: "toast",
                  boundary: floaterBoundary(anchor),
                  duration: 2000,
                });
              },
            },
            t("player.ui.dmsetting.sync_block_list"),
          ),
        ),
        // 显示区域
        renderSliderRow(
          "nova-player-dm-setting-left-area",
          t("player.ui.dmsetting.area"),
          {
            // 初始值与运行时状态默认值保持一致（75%），挂载后由 onMounted 推送真实值
            value: 75,
            // 带 dot 档位滑块：档位吸附由 Slider 的 marks 逻辑接管（步长即相邻档位间距）
            marks: AREA_MARKS,
            onChange: handleAreaChange,
            onMounted: (api) => {
              sliderApis.area = api.setValue;
            },
          },
        ),
        // 弹幕密度（参考中隐藏）
        h(
          "div",
          {
            class: "nova-player-dm-setting-left-dmDensity",
            style: { display: "none" },
          },
          h(
            "div",
            { class: "nova-player-dm-setting-left-dmDensity-left-area" },
            t("player.ui.dmsetting.density"),
          ),
          h(
            "div",
            { class: "nova-player-dm-setting-left-dmDensity-right-area" },
            h(For, {
              each: () => densityOptions,
              key: (item: unknown) =>
                typeof item === "object" && item !== null && "density" in item
                  ? String((item as { density: string }).density)
                  : "",
              render: (item: unknown) => {
                if (
                  typeof item !== "object" ||
                  item === null ||
                  !("density" in item) ||
                  !("label" in item)
                ) {
                  return h("span", {});
                }
                const density = item as { density: string; label: string };
                return h(
                  "span",
                  {
                    class: [
                      "nova-player-dm-setting-density",
                      { active: densityValueSignal.value === density.density },
                    ],
                    "data-density": density.density,
                    onClick: () => handleDensityPick(density.density),
                  },
                  density.label,
                );
              },
            }),
          ),
        ),
        // 不透明度
        renderSliderRow(
          "nova-player-dm-setting-left-opacity",
          t("player.ui.dmsetting.opacity"),
          {
            value: 100,
            onChange: handleOpacityChange,
            onMounted: (api) => {
              sliderApis.opacity = api.setValue;
            },
          },
        ),
        // 弹幕字号
        renderSliderRow(
          "nova-player-dm-setting-left-fontsize",
          t("player.ui.dmsetting.fontsize"),
          {
            value: 50,
            onChange: handleFontsizeChange,
            onMounted: (api) => {
              sliderApis.fontsize = api.setValue;
            },
          },
        ),
        // 弹幕速度
        renderSliderRow(
          "nova-player-dm-setting-left-speedplus",
          t("player.ui.dmsetting.speed"),
          {
            value: 50,
            // 带 dot 档位滑块：档位吸附由 Slider 的 marks 逻辑接管（步长即相邻档位间距）
            marks: getSpeedMarks(),
            onChange: handleSpeedChange,
            onMounted: (api) => {
              sliderApis.speed = api.setValue;
            },
          },
        ),
        // 高级设置
        h(
          "div",
          {
            class: "nova-player-dm-setting-left-more",
            onClick: () => toggleRight(true),
          },
          h(
            "span",
            { class: "nova-player-dm-setting-left-more-text" },
            t("player.ui.dmsetting.advanced"),
          ),
          h(
            "span",
            { class: "nova-player-dm-setting-left-more-senior-text" },
            t("player.ui.dmsetting.hardcore_member"),
          ),
          h(SvgIcon, null, ArrowRight()),
        ),
      ),
      // ===== 右：更多弹幕设置 =====
      h(
        "div",
        { class: "nova-player-dm-setting-right" },
        h(
          "div",
          {
            class: "nova-player-dm-setting-right-more",
            onClick: () => toggleRight(false),
          },
          h(SvgIcon, null, ArrowLeft()),
          h(
            "span",
            { class: "nova-player-dm-setting-right-more-text" },
            t("player.ui.dmsetting.more"),
          ),
        ),
        h("div", { class: "nova-player-dm-setting-right-separator" }),
        h(
          "div",
          { class: "nova-player-dm-setting-right-speedsync" },
          h(
            "span",
            { class: "nova-player-dm-setting-right-speedsync-box" },
            h(LuiCheckbox, {
              name: t("player.ui.dmsetting.speed_sync"),
            }),
          ),
        ),
        h(
          "div",
          { class: "nova-player-dm-setting-right-font" },
          h(
            "div",
            { class: "nova-player-dm-setting-right-font-title" },
            t("player.ui.dmsetting.font"),
          ),
          h(
            "div",
            { class: "nova-player-dm-setting-right-font-content" },
            h(
              "div",
              {
                // 业务包裹类保留；`lui-select` 由 @themelios/ui Select 输出，
                // 深色皮肤由 dmsetting.scss 业务作用域覆盖 --nova-* 变量完成
                class:
                  "nova-player-dm-setting-right-font-content-fontfamily",
              },
              h(LuiSelect, {
                // 结果文案由组件库内部当前项 name 驱动（切换后自动更新）
                value: FONT_FAMILIES[0]?.value ?? "",
                items: FONT_FAMILIES.map((font) => ({
                  value: font.value,
                  name: t(font.label),
                })),
              }),
            ),
          ),
          h(
            "div",
            { class: "nova-player-dm-setting-right-font-bold" },
            h(
              "span",
              { class: "nova-player-dm-setting-right-font-bold-box" },
              h(LuiCheckbox, {
                name: t("player.ui.dmsetting.bold"),
              }),
            ),
          ),
        ),
        h(
          "div",
          { class: "nova-player-dm-setting-right-fontborder" },
          h(
            "div",
            { class: "nova-player-dm-setting-right-fontborder-title" },
            t("player.ui.dmsetting.stroke_type"),
          ),
          h(
            "div",
            {
              // 业务包裹类保留；radio 结构由 @themelios/ui Radio（button 样式）输出
              class:
                "nova-player-dm-setting-right-fontborder-content",
            },
            h(LuiRadio, {
              style: "button",
              dark: true,
              columnGap: 0,
              labels: STROKE_TYPES.map((label) => ({
                value: label,
                name: t(label),
              })),
              value: strokeTypeSignal.value,
              onChange: (value: string | number) => {
                strokeTypeSignal.value = String(value);
              },
            }),
          ),
        ),
        h("div", { class: "nova-player-dm-setting-right-separator" }),
        h(
          "div",
          { class: "nova-player-dm-setting-right-reset" },
          h(LuiButton, {
            type: "transparent",
            text: t("player.ui.dmsetting.reset_default"),
            onClick: handleReset,
          }),
        ),
      ),
      ),
      // 面板浮层提示：独立声明式组件，随面板挂载 / 销毁；气泡 fixed 定位
      h(LuiTip, {
        onTipMounted: (api: TipApi): void => {
          tipApi = api;
        },
      }),
    );
  },
);
