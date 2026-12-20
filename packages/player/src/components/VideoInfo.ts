/**
 * ============================================
 * 视频统计信息组件 (VideoInfo)
 * ============================================
 */

import { h, defineComponent, useContext, useReactiveState, useTemplateRef, signal, onEffect, For } from '@themelios/framework/core';
import type { Signal } from "@themelios/framework/core";
import type { ComponentLifecycle } from "@themelios/framework/types";
import type { VNode } from "@themelios/framework/types";
import type { TypedStateManager } from "@themelios/framework/core/state";
import { StateContext, PlayerStateKeyEnum, type PlayerStateMap } from "../store/runtimeState";
import {
  formatBitrate,
  generateBitrateChart,
  generateBufferChart,
  generateFPSChart,
} from "../utils/media/chart";
import { readNativeBitrate } from "../utils/media/monitor";
import { renderSvgMarkup } from "../utils/svgMarkup";
import { SvgIcon } from "@themelios/ui";
import type { PlaybackStatsSnapshot } from "../types/mediaSurface";
import type {
  BitrateDataPoint,
  BufferDataPoint,
  FrameRateDataPoint,
} from "../utils/media/types";

/**
 * 视频信息项接口
 * 描述单条视频统计信息的标题和数据
 */
export interface VideoInfoItem {
  /** 信息项标题 */
  title: string;
  /** 信息项数据内容 */
  data: string;
}

/**
 * 视频信息组件 Props 接口
 */
export interface VideoInfoProps {
  /** 视频源地址（用于解析视频 Host） */
  src?: string;
  /**
   * 原生流媒体播放器实例提供者（dash.js / hls.js / flv.js 实例）
   *
   * 由 PlayerDocker 注入（转发 VideoPlayer 持有的 StreamMiddleware 当前
   * 生效插件）；码率曲线优先从该实例读取当前选中清晰度的静态码率，
   * 原生播放（非流媒体模式）返回 null 时回退 webkitDecodedByteCount 差分。
   */
  getNativePlayer?: () => unknown;
  /** 信息项数组，未提供时使用默认信息项 */
  items?: VideoInfoItem[];
  /**
   * 播放统计快照提供者
   *
   * 由 PlayerDocker 转发 VideoPlayer.getPlaybackStats()。信息行与三张
   * 曲线图都从这一份真实数据取值（原生后端为 1Hz 桥接统计，Web 后端为
   * 流媒体插件统计 + video 元素采样兜底），不再展示静态占位值。
   */
  getPlaybackStats?: () => PlaybackStatsSnapshot | null;
  /** 关闭面板的回调函数 */
  onClose?: () => void;
}

/**
 * 视频信息面板对外暴露的 API
 */
export interface VideoInfoApi {
  /** 打开面板 */
  open: () => void;
  /** 关闭面板 */
  close: () => void;
  /** 更新指定标题的信息项数据 */
  updateItem: (title: string, data: string) => void;
}

/** 刷新间隔（毫秒），Host 信息非响应式，仍需定时刷新；图表采样同频复用 */
const REFRESH_INTERVAL = 1000;

/** 曲线图最多保留的采样点数（1Hz 采样下即 60 秒窗口） */
const MAX_CHART_POINTS = 60;

/** 曲线图尺寸（px）：宽取面板内容区宽度，高与旧版媒体面板一致 */
const CHART_SIZE = { width: 280, height: 80 };

/**
 * 支持 Chrome 解码字节计数的 video 元素
 *
 * 标准扩展属性是 `webkitVideoDecodedByteCount`（旧内核为
 * `webkitDecodedByteCount`），lib.dom 无声明，经类型谓词收窄。
 */
interface DecodedBytesVideo extends HTMLVideoElement {
  /** 累计已解码视频字节数（Chrome 扩展），差分除以时间即估算码率 */
  webkitVideoDecodedByteCount?: number;
  /** 旧内核别名 */
  webkitDecodedByteCount?: number;
}

/** 读取已解码视频字节数（新旧属性名兼容），无此能力返回 null */
const readDecodedBytes = (video: HTMLVideoElement): number | null => {
  const target = video as DecodedBytesVideo;
  if (typeof target.webkitVideoDecodedByteCount === "number") {
    return target.webkitVideoDecodedByteCount;
  }
  if (typeof target.webkitDecodedByteCount === "number") {
    return target.webkitDecodedByteCount;
  }
  return null;
};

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

/**
 * 默认信息项列表（标题沿用既有面板；数据由实时统计刷新）
 */
const DEFAULT_INFO_ITEMS: VideoInfoItem[] = [
  { title: "媒体类型:", data: "—" },
  { title: "播放器类型:", data: "—" },
  { title: "分辨率:", data: "—" },
  { title: "视频编码:", data: "—" },
  { title: "音频编码:", data: "—" },
  { title: "视频码率:", data: "—" },
  { title: "音频码率:", data: "—" },
  { title: "视频 Host:", data: "—" },
  { title: "视频缓存速度:", data: "—" },
  { title: "视频缓冲时长:", data: "—" },
];

/**
 * 视频信息组件
 */
export const VideoInfo = defineComponent<VideoInfoProps>(
  (props, lifecycle: ComponentLifecycle) => {
    // ============================================
    // 状态管理器（通过 Context 获取）
    // ============================================

    /** 运行时状态管理器，用于读取分辨率 / 缓冲等实时数据 */
    const stateMgr = useContext<TypedStateManager<PlayerStateMap> | null>(
      StateContext,
    );

    // ============================================
    // 响应式状态 Signal（useReactiveState 返回 Signal，读取 .value 自动建立依赖）
    // 在 onEffect / _reactiveText 内读取 .value，signal 变化时自动更新
    // ============================================

    /** 面板可见性 Signal（驱动 nova-player-active 类） */
    const visibleSignal = signal<boolean>(false);

    /** 视频分辨率 Signal（驱动分辨率信息行文本） */
    const videoWidthSignal = stateMgr
      ? useReactiveState(stateMgr, PlayerStateKeyEnum.VIDEO_WIDTH, lifecycle)
      : signal<unknown>(undefined);
    const videoHeightSignal = stateMgr
      ? useReactiveState(stateMgr, PlayerStateKeyEnum.VIDEO_HEIGHT, lifecycle)
      : signal<unknown>(undefined);

    /** 缓冲进度 Signal（驱动缓存速度信息行文本） */
    const bufferedSignal = stateMgr
      ? useReactiveState(stateMgr, PlayerStateKeyEnum.BUFFERED, lifecycle)
      : signal<unknown>(undefined);

    /**
     * 信息项数据 Signal 映射
     * key = 信息项标题，value = 对应的 signal
     * updateItem 时写入 signal，_reactiveText 自动更新 Text 节点
     */
    const itemDataSignals = new Map<string, Signal<string>>();

    /**
     * 获取或创建指定标题的信息项数据 Signal
     * @param title - 信息项标题
     * @param initialData - 初始数据
     * @returns 该信息项的 data Signal
     */
    const getItemDataSignal = (
      title: string,
      initialData: string,
    ): Signal<string> => {
      let sig = itemDataSignals.get(title);
      if (!sig) {
        sig = signal<string>(initialData);
        itemDataSignals.set(title, sig);
      }
      return sig;
    };

    // ============================================
    // DOM 引用（仅保留响应式系统无法替代的部分）
    // ============================================

    /** 定时刷新计时器 ID（仅 Host 信息非响应式，需定时刷新） */
    let refreshTimer: ReturnType<typeof setInterval> | null = null;

    /** 实际渲染的信息项列表 */
    const infoItems: VideoInfoItem[] = props.items ?? DEFAULT_INFO_ITEMS;

    // ============================================
    // 数据更新（信号驱动，无需 querySelector）
    // ============================================

    /**
     * 更新指定标题的信息项数据
     * 写入对应的 signal，_reactiveText 自动更新 Text 节点（无需 querySelector）
     * @param title - 要更新的信息项标题
     * @param data - 新的数据内容
     */
    const updateItem = (title: string, data: string): void => {
      const sig = itemDataSignals.get(title);
      if (sig) sig.value = data;
    };

    // ============================================
    // 响应式刷新：状态数据（signal 变化自动更新信息项文本）
    // ============================================

    if (stateMgr) {
      /**
       * 视频分辨率变化时自动刷新「分辨率:」信息项
       * signal 变化 → onEffect 重跑 → updateItem 写入 signal → _reactiveText 自动更新文本
       */
      onEffect(lifecycle, () => {
        const width = (videoWidthSignal.value as number | undefined) ?? 0;
        const height = (videoHeightSignal.value as number | undefined) ?? 0;
        if (width > 0 && height > 0) {
          updateItem("分辨率:", `${width} x ${height}`);
        }
      });

      /**
       * 缓冲进度变化时刷新「视频缓冲时长:」信息项
       * （缓存速度由统计快照在 refreshInfoRows 中写入，两者不要混用）
       */
      onEffect(lifecycle, () => {
        const buffered = (bufferedSignal.value as number | undefined) ?? 0;
        if (buffered > 0) {
          updateItem("视频缓冲时长:", `已缓冲 ${buffered.toFixed(1)}s`);
        }
      });
    }

    // ============================================
    // 曲线图（码率 / 缓冲区 / 帧率，1Hz 采样 + SVG 重绘）
    // 图表为命令式渲染：generateXxxChart 生成 SVG 标记串，
    // renderSvgMarkup 解析后替换容器子节点（响应式系统不参与）
    // ============================================

    /** 面板根元素引用（用于向上定位播放器容器内的 video 元素） */
    const rootRef = useTemplateRef<HTMLDivElement>(lifecycle, "infoRootRef");

    /** 三个图表容器引用（SVG 渲染目标） */
    const bitrateChartRef = useTemplateRef<HTMLDivElement>(
      lifecycle,
      "bitrateChartRef",
    );
    const bufferChartRef = useTemplateRef<HTMLDivElement>(
      lifecycle,
      "bufferChartRef",
    );
    const fpsChartRef = useTemplateRef<HTMLDivElement>(lifecycle, "fpsChartRef");

    /** 三条曲线的采样数据（环形窗口：超限丢弃最旧点） */
    const bitrateData: BitrateDataPoint[] = [];
    const bufferData: BufferDataPoint[] = [];
    const fpsData: FrameRateDataPoint[] = [];

    /** 差分基线（null 表示首次采样，只记基线不出数据点） */
    let videoEl: HTMLVideoElement | null = null;
    let lastSampleTime = 0;
    let lastDecodedBytes: number | null = null;
    let lastTotalFrames: number | null = null;
    let lastDroppedFrames: number | null = null;

    /**
     * 定位播放器内的 video 元素：面板根向上找 .nova-player-container
     * 再向下查 video（与 VideoPlayer 内部 closest 定位同一约定）
     */
    const findVideo = (): HTMLVideoElement | null => {
      const root = rootRef.value;
      if (!root) return null;
      const container = root.closest(".nova-player-container");
      const video = container?.querySelector("video");
      return typeof HTMLVideoElement !== "undefined" &&
        video instanceof HTMLVideoElement
        ? video
        : null;
    };

    /** 采样数据点入窗（环形窗口） */
    const pushPoint = <T extends { timestamp: number }>(
      data: T[],
      point: T,
    ): void => {
      data.push(point);
      if (data.length > MAX_CHART_POINTS) {
        data.shift();
      }
    };

    /**
     * 刷新信息行（真实数据，不做静态占位）
     *
     * 原生后端与 Web 后端都经 props.getPlaybackStats() 取统一快照；
     * 缺失字段显示「—」，避免展示假数据。
     */
    const refreshInfoRows = (): void => {
      const stats = props.getPlaybackStats?.() ?? null;
      if (!stats) return;

      const resolution =
        stats.width > 0 && stats.height > 0
          ? `${stats.width} x ${stats.height}`
          : "—";
      updateItem("媒体类型:", stats.mediaType || "—");
      updateItem("播放器类型:", stats.playerType || "—");
      updateItem("分辨率:", resolution);
      updateItem("视频编码:", stats.videoCodec || "—");
      updateItem("音频编码:", stats.audioCodec || "—");
      updateItem("视频码率:", stats.videoBitrate > 0 ? formatBitrate(stats.videoBitrate) : "—");
      updateItem("音频码率:", stats.audioBitrate > 0 ? formatBitrate(stats.audioBitrate) : "—");
      updateItem("视频 Host:", stats.host || "—");
      updateItem(
        "视频缓存速度:",
        stats.downloadSpeed > 0 ? formatBitrate(stats.downloadSpeed) : "—",
      );
      updateItem(
        "视频缓冲时长:",
        stats.bufferAhead > 0 ? `${stats.bufferAhead.toFixed(1)}s` : "—",
      );
    };

    /**
     * 一次采样 tick：取统计快照差分 / 重绘三张图
     *
     * 数据优先级：
     * - 码率：桥接/插件统计的当前档位码率（bps）→ 解码字节差分 → hls/dash 静态码率
     * - 缓冲：统计快照 bufferAhead → video.buffered 末端差
     * - 帧率：原生 stats.fps → getVideoPlaybackQuality 帧计数差分
     * 原生模式没有 `<video>`，三条曲线全部走统计快照。
     */
    const sampleCharts = (): void => {
      const now = Date.now();
      const elapsed = lastSampleTime > 0 ? (now - lastSampleTime) / 1000 : 0;
      lastSampleTime = now;
      const stats = props.getPlaybackStats?.() ?? null;

      // video 元素仅在 Web 后端存在；切换清晰度换元素时重置差分基线
      const currentVideo = findVideo();
      if (currentVideo !== videoEl) {
        videoEl = currentVideo;
        lastDecodedBytes = null;
        lastTotalFrames = null;
        lastDroppedFrames = null;
      }

      // ── 缓冲 ──
      if (stats) {
        pushPoint(bufferData, {
          timestamp: now,
          videoBuffer: stats.bufferAhead,
          audioBuffer: 0,
        });
      } else if (videoEl) {
        const buffered = videoEl.buffered;
        const bufferAhead =
          buffered.length > 0
            ? Math.max(0, buffered.end(buffered.length - 1) - videoEl.currentTime)
            : 0;
        pushPoint(bufferData, {
          timestamp: now,
          videoBuffer: bufferAhead,
          audioBuffer: 0,
        });
      }

      // ── 帧率 ──
      if (stats && stats.fps > 0) {
        pushPoint(fpsData, { timestamp: now, fps: stats.fps, droppedFrames: 0 });
        lastTotalFrames = null;
        lastDroppedFrames = null;
      } else if (
        videoEl &&
        typeof videoEl.getVideoPlaybackQuality === "function"
      ) {
        const quality = videoEl.getVideoPlaybackQuality();
        const total = quality.totalVideoFrames;
        const dropped = quality.droppedVideoFrames;
        if (lastTotalFrames !== null && lastDroppedFrames !== null && elapsed > 0) {
          pushPoint(fpsData, {
            timestamp: now,
            fps: Math.max(0, (total - lastTotalFrames) / elapsed),
            droppedFrames: Math.max(0, dropped - lastDroppedFrames),
          });
        }
        lastTotalFrames = total;
        lastDroppedFrames = dropped;
      }

      // ── 码率 ──
      const statsBitrate =
        stats && (stats.totalBitrate > 0 || stats.videoBitrate > 0)
          ? stats.totalBitrate || stats.videoBitrate
          : 0;
      const decodedBytes = videoEl ? readDecodedBytes(videoEl) : null;
      if (statsBitrate > 0) {
        pushPoint(bitrateData, {
          timestamp: now,
          totalBitrate: statsBitrate,
          videoBitrate: stats?.videoBitrate || statsBitrate,
          audioBitrate: stats?.audioBitrate || 0,
        });
        lastDecodedBytes = decodedBytes;
      } else if (videoEl && decodedBytes !== null) {
        if (lastDecodedBytes !== null && elapsed > 0) {
          const bps = Math.max(0, ((decodedBytes - lastDecodedBytes) * 8) / elapsed);
          pushPoint(bitrateData, {
            timestamp: now,
            totalBitrate: bps,
            videoBitrate: bps,
            audioBitrate: 0,
          });
        }
        lastDecodedBytes = decodedBytes;
      } else {
        const nativeBitrate = readNativeBitrate(props.getNativePlayer?.() ?? null);
        if (nativeBitrate) {
          pushPoint(bitrateData, {
            timestamp: now,
            totalBitrate: nativeBitrate.totalBitrate,
            videoBitrate: nativeBitrate.videoBitrate,
            audioBitrate: nativeBitrate.audioBitrate,
          });
        }
      }

      // 重绘三张图（renderSvgMarkup 负责解析与挂载，空数据时图表自绘占位）
      renderSvgMarkup(
        bitrateChartRef.value,
        generateBitrateChart(bitrateData, CHART_SIZE),
      );
      renderSvgMarkup(
        bufferChartRef.value,
        generateBufferChart(bufferData, CHART_SIZE),
      );
      renderSvgMarkup(
        fpsChartRef.value,
        generateFPSChart(fpsData, CHART_SIZE),
      );
    };

    // ============================================
    // 显隐控制（signal 驱动根节点 class，编译器自动 __reactiveAttrs + normalizeClass）
    // ============================================

    /**
     * 定时刷新 tick：Host 刷新 + 曲线图采样（同一频率，共用定时器）
     */
    const refreshTick = (): void => {
      refreshInfoRows();
      sampleCharts();
    };

    /**
     * 显示信息面板，并启动定时刷新（Host + 图表采样）
     */
    const open = (): void => {
      visibleSignal.value = true;
      if (refreshTimer === null) {
        // 重置采样时钟：面板重开时 elapsed 从本次算起，避免休眠期大跳变
        lastSampleTime = 0;
        refreshTick();
        refreshTimer = setInterval(refreshTick, REFRESH_INTERVAL);
      }
    };

    /** 隐藏信息面板，并停止定时刷新 */
    const close = (): void => {
      visibleSignal.value = false;
      if (refreshTimer !== null) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
    };

    // ============================================
    // 生命周期钩子
    // ============================================

    /**
     * 组件挂载后，通过事件向外暴露控制方法
     */
    lifecycle.onMounted = (): void => {
      lifecycle.emit?.("videoInfoMounted", {
        open,
        close,
        updateItem,
      } satisfies VideoInfoApi);
    };

    /**
     * 组件销毁前，停止定时刷新
     */
    lifecycle.onBeforeDestroy = (): void => {
      if (refreshTimer !== null) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
    };

    // ============================================
    // 组件渲染（DOM 结构与既有实现一致）
    // ============================================

    return h(
      "div",
      {
        class: [
          "nova-player-info-container",
          { "nova-player-active": visibleSignal.value },
        ],
        // 面板根引用：曲线图采样时向上定位播放器容器内的 video 元素
        ref: "infoRootRef",
      },
      h(
        "div",
        { class: "nova-player-info-title" },
        "统计信息",
        h(
          "span",
          {
            class: "nova-player-info-close",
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
        { class: "nova-player-info-panel" },
        // For 组件：key-based 精准更新，每个信息项只渲染一次
        // _reactiveText 在 signal 变化时自动更新对应 Text 节点，不重渲染
        h(For, {
          each: infoItems,
          key: (item: unknown, _index: number) => (item as VideoInfoItem).title,
          render: (item: unknown, _index: number) => {
            const infoItem = item as VideoInfoItem;
            const dataSignal = getItemDataSignal(infoItem.title, infoItem.data);
            return h(
              "div",
              { class: "info-line" },
              h("span", { class: "info-title" }, infoItem.title),
              h(
                "span",
                { class: "info-data" },
                // 编译器自动检测动态表达式 dataSignal.value 并包装为 _reactiveText
                dataSignal.value,
              ),
            );
          },
        }),
        // ===== 三个曲线图（信息行下方，1Hz 采样差分：码率 / 缓冲 / 帧率） =====
        // 命令式 SVG 渲染区：容器 ref 供 sampleCharts 写入，首次采样前为空
        h(
          "div",
          { class: "info-chart-section" },
          h("div", { class: "info-chart-title" }, "码率曲线"),
          h("div", { class: "info-chart-container", ref: "bitrateChartRef" }),
        ),
        h(
          "div",
          { class: "info-chart-section" },
          h("div", { class: "info-chart-title" }, "缓冲区曲线"),
          h("div", { class: "info-chart-container", ref: "bufferChartRef" }),
        ),
        h(
          "div",
          { class: "info-chart-section" },
          h("div", { class: "info-chart-title" }, "帧率曲线"),
          h("div", { class: "info-chart-container", ref: "fpsChartRef" }),
        ),
      ),
    );
  },
);
