/**
 * ============================================
 * 弹幕列表面板视图（DanmakuList）
 * 样式作用域：挂载容器由插件追加 .danmaku-wrap，本组件不额外包 DOM。
 */

import { defineComponent, destroy, For, h, mount, signal, t, onEffect, Show } from '@themelios/framework/core';
import type { VNode } from "@themelios/framework/types";
import type { DanmakuItem as PlayerDanmakuItem } from "nova-video-player";
import {
  Button as LuiButton,
  Checkbox as LuiCheckbox,
  Collapse as LuiCollapse,
  ColorPicker as LuiColorPicker,
  Dialog as LuiDialog,
  Dropdown as LuiDropdown,
  Input as LuiInput,
  LongList as LuiLongList,
  Select as LuiSelect,
  Switch as LuiSwitch,
  Tabs as LuiTabs,
} from "nova-video-player";
import type { CollapseApi as LuiCollapseApi } from "nova-video-player";
import type { LongListApi as LuiLongListApi } from "nova-video-player";

import {
  CloseIcon,
  CollapseArrowIcon,
  DateNextIcon,
  DatePrevIcon,
  DropdownIcon,
  ListSyncIcon,
  SortArrowIcon,
  SyncIcon,
  TrashIcon,
} from "./icons";
import type {
  AdvDanmakuForm,
  BlockTab,
  BlockWordItem,
  DanmakuListProps,
  DanmakuListRow,
  DanmakuListViewHandle,
  DanmakuLoadingState,
  DanmakuMenu,
  DanmakuOrderKey,
} from "./types";

// ============================================
// i18n key 表
// ============================================

/** 弹幕列表面板文案 key（统一 player.ui.danmaku.* 命名空间） */
const KEYS = {
  listTitle: "player.ui.danmaku.listTitle",
  blockMenu: "player.ui.danmaku.block",
  advMenu: "player.ui.danmaku.adv",
  time: "player.ui.danmaku.time",
  content: "player.ui.danmaku.content",
  sendTime: "player.ui.danmaku.sendTime",
  loading: "player.ui.danmaku.loading",
  loadFailed: "player.ui.danmaku.loadFailed",
  retry: "player.ui.danmaku.retry",
  viewHistory: "player.ui.danmaku.viewHistory",
  selected: "player.ui.danmaku.selected",
  itemUnit: "player.ui.danmaku.itemUnit",
  deselect: "player.ui.danmaku.deselect",
  batchBlock: "player.ui.danmaku.batchBlock",
  blockUser: "player.ui.danmaku.blockUser",
  cancelBlockUser: "player.ui.danmaku.cancelBlockUser",
  report: "player.ui.danmaku.report",
  recall: "player.ui.danmaku.recall",
  blockList: "player.ui.danmaku.blockList",
  syncBlockList: "player.ui.danmaku.syncBlockList",
  syncBlockWord: "player.ui.danmaku.syncBlockWord",
  addPlaceholder: "player.ui.danmaku.addPlaceholder",
  add: "player.ui.danmaku.add",
  blockText: "player.ui.danmaku.blockText",
  blockRegex: "player.ui.danmaku.blockRegex",
  blockUserTab: "player.ui.danmaku.blockUserTab",
  status: "player.ui.danmaku.status",
  operation: "player.ui.danmaku.operation",
  sync: "player.ui.danmaku.sync",
  statusOn: "player.ui.danmaku.statusOn",
  statusOff: "player.ui.danmaku.statusOff",
  unknownDate: "player.ui.danmaku.unknownDate",
  downloadBlockList: "player.ui.danmaku.downloadBlockList",
  loginDownloadBlockList: "player.ui.danmaku.loginDownloadBlockList",
  downloadedBlockList: "player.ui.danmaku.downloadedBlockList",
  specialDanmaku: "player.ui.danmaku.specialDanmaku",
  subtitleDanmaku: "player.ui.danmaku.subtitleDanmaku",
  blockedDanmaku: "player.ui.danmaku.blockedDanmaku",
  deletingDanmaku: "player.ui.danmaku.deletingDanmaku",
  basDanmaku: "player.ui.danmaku.basDanmaku",
  yearDisplay: "player.ui.danmaku.yearDisplay",
  historyDateLabel: "player.ui.danmaku.historyDateLabel",
  advColor: "player.ui.danmaku.adv.color",
  advFontSize: "player.ui.danmaku.adv.fontSize",
  advFontFamily: "player.ui.danmaku.adv.fontFamily",
  advStroke: "player.ui.danmaku.adv.stroke",
  advZRotate: "player.ui.danmaku.adv.zRotate",
  advYRotate: "player.ui.danmaku.adv.yRotate",
  advDuration: "player.ui.danmaku.adv.duration",
  advOpacity: "player.ui.danmaku.adv.opacity",
  advATime: "player.ui.danmaku.adv.aTime",
  advADelay: "player.ui.danmaku.adv.aDelay",
  advSpeedup: "player.ui.danmaku.adv.speedup",
  advWay: "player.ui.danmaku.adv.way",
  advWayStart: "player.ui.danmaku.adv.wayStart",
  advWayPath: "player.ui.danmaku.adv.wayPath",
  advCoordinates: "player.ui.danmaku.adv.coordinates",
  advPercent: "player.ui.danmaku.adv.percent",
  advStart: "player.ui.danmaku.adv.start",
  advEnd: "player.ui.danmaku.adv.end",
  advTracking: "player.ui.danmaku.adv.tracking",
  advBody: "player.ui.danmaku.adv.body",
  advShowtime: "player.ui.danmaku.adv.showtime",
  advCurrentTime: "player.ui.danmaku.adv.currentTime",
  advTest: "player.ui.danmaku.adv.test",
  advSend: "player.ui.danmaku.adv.send",
  advDialogText: "player.ui.danmaku.adv.dialogText",
  advDialogNo: "player.ui.danmaku.adv.dialogNo",
  advDialogCoin: "player.ui.danmaku.adv.dialogCoin",
  fontHei: "player.ui.danmaku.font.hei",
  fontSong: "player.ui.danmaku.font.song",
  fontNSong: "player.ui.danmaku.font.nsong",
  fontFangSong: "player.ui.danmaku.font.fangsong",
  fontYaHei: "player.ui.danmaku.font.yahei",
} as const;

// ============================================
// 布局常量（与源组件一致）
// ============================================

/** 行高：.lui-long-list-item / .dm-info-row 固定 24px */
const ROW_HEIGHT = 24;
/** 列表头 .nova-player-dm-function 高度 */
const HEADER_ROW_HEIGHT = 32;
/** 底部「查看历史弹幕」高度 + margin-top（31 + 8） */
const FOOTER_BLOCK_HEIGHT = 39;
/** 计算列表可视高度时扣除的固定高度（与源组件 height - 32 - 39 一致） */
const LIST_HEIGHT_OFFSET = HEADER_ROW_HEIGHT + FOOTER_BLOCK_HEIGHT;
/** 折叠面板 header 高度 */
const COLLAPSE_HEADER_HEIGHT = 44;
/** 面板默认高度 */
const DEFAULT_VIEWPORT_HEIGHT = 380;

/** 历史弹幕默认可用日期（yyyy-MM-dd，与源组件证据一致） */
const DEFAULT_HISTORY_DATES: readonly string[] = [
  "2026-10-01",
  "2026-10-02",
  "2026-10-03",
  "2026-10-04",
  "2026-10-06",
  "2026-10-07",
  "2026-10-08",
  "2026-10-09",
  "2026-10-11",
  "2026-10-15",
  "2026-10-17",
  "2026-10-18",
  "2026-10-22",
  "2026-10-23",
];

/** 高级弹幕色板（12 色，顺序与源组件一致） */
const ADV_COLORS: readonly string[] = [
  "#FE0302",
  "#FF7204",
  "#FFAA02",
  "#FFD302",
  "#FFFF00",
  "#A0EE00",
  "#00CD00",
  "#019899",
  "#4266BE",
  "#89D5FF",
  "#CC02ED",
  "#770088",
];

/** 高级弹幕字体列表（labelKey 走 i18n） */
const ADV_FONT_FAMILIES: ReadonlyArray<AdvFontFamily> = [
  { labelKey: KEYS.fontHei, value: 'SimHei, "Microsoft JhengHei"' },
  { labelKey: KEYS.fontSong, value: "SimSun" },
  { labelKey: KEYS.fontNSong, value: "NSimSun" },
  { labelKey: KEYS.fontFangSong, value: "FangSong" },
  { labelKey: KEYS.fontYaHei, value: '"Microsoft YaHei"' },
];

/** 高级弹幕表单默认值 */
const DEFAULT_ADV_FORM: AdvDanmakuForm = {
  color: "#FFFFFF",
  size: "36",
  fontFamily: 'SimHei, "Microsoft JhengHei"',
  stroke: true,
  zRotate: "0",
  yRotate: "0",
  duration: "4.5",
  sOpacity: "1",
  eOpacity: "1",
  aTime: "500",
  aDelay: "0",
  speedup: true,
  way: "start",
  percent: false,
  startX: "0",
  startY: "0",
  endX: "0",
  endY: "0",
  text: "",
  currentTime: true,
  showtime: "",
};

/** 星期文案 key（0=周日） */
const WEEK_KEYS: readonly string[] = [
  "player.ui.danmaku.week.0",
  "player.ui.danmaku.week.1",
  "player.ui.danmaku.week.2",
  "player.ui.danmaku.week.3",
  "player.ui.danmaku.week.4",
  "player.ui.danmaku.week.5",
  "player.ui.danmaku.week.6",
];

/** 月份文案 key（1 月 → 12 月） */
const MONTH_KEYS: readonly string[] = [
  "player.ui.danmaku.month.1",
  "player.ui.danmaku.month.2",
  "player.ui.danmaku.month.3",
  "player.ui.danmaku.month.4",
  "player.ui.danmaku.month.5",
  "player.ui.danmaku.month.6",
  "player.ui.danmaku.month.7",
  "player.ui.danmaku.month.8",
  "player.ui.danmaku.month.9",
  "player.ui.danmaku.month.10",
  "player.ui.danmaku.month.11",
  "player.ui.danmaku.month.12",
];

/** 屏蔽设定 tab 项 */
interface BlockTabItem {
  /** tab 标识 */
  key: BlockTab;
  /** 文案 i18n key */
  labelKey: string;
}

/** 高级弹幕字体项 */
interface AdvFontFamily {
  /** 文案 i18n key */
  labelKey: string;
  /** CSS font-family 值 */
  value: string;
}

/** 数字型表单字段（高级弹幕 spinner 使用） */
type AdvNumberField =
  | "size"
  | "zRotate"
  | "yRotate"
  | "duration"
  | "sOpacity"
  | "eOpacity"
  | "aTime"
  | "aDelay"
  | "startX"
  | "startY"
  | "endX"
  | "endY";

// ============================================
// 数据格式化工具
// ============================================

/** 事件目标收窄：input 元素（替代 as 断言） */
function inputElement(event: Event): HTMLInputElement | null {
  return event.currentTarget instanceof HTMLInputElement
    ? event.currentTarget
    : null;
}

/** 秒 -> mm:ss（超过 1 小时展开为 h:mm:ss） */
function formatRowTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 时间戳（毫秒） -> MM-dd HH:mm */
function formatSendDate(timestamp: number): string {
  const date = new Date(timestamp);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

/** 数值 ID 是否可作为发送时间戳（本地发送使用 Date.now() 作为 id） */
function idTimestamp(id: string | number): number {
  const value = typeof id === "number" ? id : Number(id);
  return Number.isFinite(value) && value >= 1_000_000_000_000 ? value : 0;
}

/** 时间戳（毫秒） -> yyyy-MM-dd（本地时区，历史弹幕日期 key） */
function formatDateKeyFromTs(timestamp: number): string {
  const date = new Date(timestamp);
  return formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

/** 播放器弹幕 -> 列表展示行（时间 / 发送时间在此统一格式化） */
function toListRow(item: PlayerDanmakuItem): DanmakuListRow {
  // 优先使用数据源发送时间戳；缺省时回落为「id 为毫秒时间戳」（本地发送）
  const sentAt =
    typeof item.sentAt === "number" && Number.isFinite(item.sentAt)
      ? item.sentAt
      : 0;
  const ts = sentAt > 0 ? sentAt : idTimestamp(item.id);
  const row: DanmakuListRow = {
    id: item.id,
    time: formatRowTime(item.time),
    text: item.text,
    date: ts > 0 ? formatSendDate(ts) : "",
    stime: item.time,
    dateTs: ts,
    own: item.uid === 1 || item.uid === "1",
  };
  if (ts > 0) row.dateKey = formatDateKeyFromTs(ts);
  if (typeof item.userId === "string") row.uhash = item.userId;
  if (typeof item.userName === "string") row.uname = item.userName;
  if (item.type !== undefined) row.mode = Number(item.type);
  return row;
}

/** 播放器弹幕列表 -> 展示行列表 */
function toListRows(list: readonly PlayerDanmakuItem[]): DanmakuListRow[] {
  return list.map((item) => toListRow(item));
}

/** 数值递增（保留 step 的小数位，与源组件一致） */
function bumpValue(
  raw: string,
  delta: number,
  min: number,
  max: number,
  step: number,
): string {
  const base = Number.parseFloat(raw);
  const current = Number.isFinite(base) ? base : 0;
  const next = Math.max(min, Math.min(max, current + delta * step));
  const text = String(step);
  const dot = text.indexOf(".");
  const digits = dot >= 0 ? text.length - dot - 1 : 0;
  return digits > 0 ? next.toFixed(digits) : String(next);
}

/** yyyy-MM-dd */
function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 当前日期分量 */
function nowDate(): { year: number; month: number; day: number } {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

// ============================================
// 表单子组件：数字步进器
// ============================================

/** 数字步进器属性 */
interface NumberSpinnerProps {
  /** 当前值 */
  value: () => string;
  /** 最小值 */
  min: number;
  /** 最大值 */
  max: number;
  /** 步进值 */
  step: number;
  /** data-key 标识（与源 DOM 一致） */
  dataKey: string;
  /** 步进 +1 */
  stepUp: () => void;
  /** 步进 -1 */
  stepDown: () => void;
  /** 输入回调 */
  onInput: (value: string) => void;
}

/** 数字步进器（组件库 Input type=number，自带上下步进） */
const NumberSpinner = defineComponent<NumberSpinnerProps>(
  (props, lifecycle) => {
    let inputApi: {
      setValue: (value: string) => void;
      getValue: () => string;
    } | null = null;

    /** 外部值变化时同步输入框（组件库 Input 的 setValue 不触发 onChange） */
    onEffect(lifecycle, () => {
      const value = props.value();
      if (inputApi !== null && inputApi.getValue() !== value) {
        inputApi.setValue(value);
      }
    });

    return h(
      "span",
      {
        class: "nova-player-adv-danmaku-spinner",
        "data-min": String(props.min),
        "data-max": String(props.max),
        "data-step": String(props.step),
        "data-key": props.dataKey,
        "data-origin": props.value(),
      },
      h(LuiInput, {
        type: "number",
        value: props.value(),
        step: props.step,
        min: props.min,
        max: props.max,
        onInput: props.onInput,
        onInputMounted: (api: {
          setValue: (value: string) => void;
          getValue: () => string;
        }) => {
          inputApi = api;
        },
      }),
    );
  },
);

// ============================================
// 表单子组件：复选框
// ============================================

/** 复选框属性 */
interface CheckboxProps {
  /** 追加类名（源组件 bpx-player-adv-danmaku-* 定位类） */
  className?: string;
  /** 当前勾选态 */
  checked: () => boolean;
  /** 文案 i18n key */
  labelKey: string;
  /** 勾选变化回调 */
  onChange: (checked: boolean) => void;
}

/** 复选框（组件库 Checkbox，外层保留高级弹幕定位类） */
const Checkbox = defineComponent<CheckboxProps>((props, lifecycle) => {
  /** 组件库 Checkbox API（受控回显） */
  let checkboxApi: { setValue: (value: boolean) => void } | null = null;

  /** 外部勾选态变化时同步组件库 Checkbox */
  onEffect(lifecycle, () => {
    const checked = props.checked();
    checkboxApi?.setValue(checked);
  });

  return h(
    "span",
    {
      class: `nova-player-adv-danmaku-checkbox ${props.className ?? ""}`,
    },
    h(LuiCheckbox, {
      name: t(props.labelKey),
      value: props.checked(),
      onChange: props.onChange,
      onCheckboxMounted: (api: { setValue: (value: boolean) => void }) => {
        checkboxApi = api;
      },
    }),
  );
});

// ============================================
// 弹幕列表视图组件
// ============================================

/** 弹幕列表面板（三面板：弹幕列表 / 屏蔽设定 / 高级弹幕） */
export const DanmakuList = defineComponent<DanmakuListProps>(
  (props, lifecycle) => {
    // ============================================
    // 基础状态
    // ============================================

    /** 是否登录（影响举报 / 历史弹幕 / 同步屏蔽列表） */
    const isLoggedIn = (): boolean => props.loggedIn === true;

    /** 当前数据行（插件经 signal 传入，读取即建立依赖） */
    const rows = (): readonly DanmakuListRow[] => props.rows ?? [];

    /** 折叠态（true = 折叠） */
    const folded = signal<boolean>(props.defaultExpanded !== true);

    /** 当前菜单面板 */
    const menu = signal<DanmakuMenu>("LIST");

    /** 加载状态 */
    const loadingState = signal<DanmakuLoadingState>(1);

    /** 高级弹幕付费确认弹窗 */
    const advDialogOpen = signal<boolean>(false);

    /** 排序键 */
    const orderKey = signal<DanmakuOrderKey>("stime");

    /** 排序箭头是否可见（源组件首次点击前不显示） */
    const orderVisible = signal<boolean>(false);

    /** 升序 / 降序 */
    const positive = signal<boolean>(true);

    /** 选中日期（历史弹幕） */
    const selectedDateKey = signal<string | null>(null);

    /** 日期选择器展开态 */
    const datePickerOpen = signal<boolean>(false);

    // ============================================
    // 尺寸派生：外层高度 -> body -> 列表可视高度
    // ============================================

    /** 面板整体高度（px） */
    const panelHeight = (): number =>
      typeof props.height === "number" && Number.isFinite(props.height)
        ? props.height
        : DEFAULT_VIEWPORT_HEIGHT;

    /** 面板 body 高度（扣除折叠 header） */
    const bodyHeight = (): number =>
      Math.max(0, panelHeight() - COLLAPSE_HEADER_HEIGHT);

    /** 列表可视高度（扣除排序头与底部历史按钮） */
    const listHeight = (): number =>
      Math.max(0, bodyHeight() - LIST_HEIGHT_OFFSET);

    // ============================================
    // 历史日期过滤
    // ============================================

    /** 历史日期标签（选中日期后展示「(M月D日)」） */
    const historyLabel = (): string => {
      const key = selectedDateKey.value;
      if (key === null) return "";
      const segments = key.split("-").map((part) => Number.parseInt(part, 10));
      const month = segments[1];
      const day = segments[2];
      if (!month || !day) return "";
      return t(KEYS.historyDateLabel, { month, day });
    };

    /** 过滤后的数据行（选中历史日期时优先展示当日弹幕） */
    const sourceRows = (): readonly DanmakuListRow[] => {
      const all = rows();
      const key = selectedDateKey.value;
      if (key === null) return all;
      const segments = key.split("-").map((part) => Number.parseInt(part, 10));
      const month = segments[1];
      const day = segments[2];
      if (!month || !day) return all;
      const mmdd = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const matched = all.filter((row) => row.date.startsWith(mmdd));
      return matched.length > 0 ? matched : all;
    };

    // ============================================
    // 排序
    // ============================================

    /** 排序后的数据行 */
    const sortedRows = (): readonly DanmakuListRow[] => {
      const key = orderKey.value;
      const list = sourceRows().slice();
      if (key === "text") {
        list.sort((a, b) =>
          String(a.text).localeCompare(String(b.text), "zh-Hans-CN"),
        );
      } else {
        const value = (row: DanmakuListRow): number =>
          key === "stime" ? row.stime : row.dateTs;
        list.sort((a, b) => value(a) - value(b));
      }
      return positive.value ? list : list.reverse();
    };

    /** 点击排序表头：同列切换正反序，换列重置升序 */
    const handleOrderClick = (key: DanmakuOrderKey): void => {
      if (orderKey.value === key) {
        positive.value = !positive.value;
      } else {
        orderKey.value = key;
        positive.value = true;
      }
      orderVisible.value = true;
      longListApi?.scrollToTop();
      props.handlers?.onOrderChange?.({
        order: orderKey.value,
        positive: positive.value,
      });
    };

    // ============================================
    // 列表滚动（虚拟窗口 / 滚动条由组件库 LongList 提供）
    // ============================================

    /** 列表滚动 API（LongList 挂载后回调注入） */
    let longListApi: LuiLongListApi | null = null;

    // ============================================
    // 选中 / 屏蔽
    // ============================================

    /** 行唯一 key */
    const keyOf = (row: DanmakuListRow): string => `d:${String(row.id)}`;

    /** 选中行 key 集合 */
    const selected = signal<ReadonlySet<string>>(new Set<string>());
    /** 屏蔽行 key 集合 */
    const blockedIds = signal<ReadonlySet<string>>(new Set<string>());
    /** 屏蔽用户 key 集合 */
    const blockedUsers = signal<ReadonlySet<string>>(new Set<string>());

    /** 行是否已屏蔽 */
    const isBlocked = (row: DanmakuListRow): boolean => {
      const key = keyOf(row);
      return (
        row.blocked === true ||
        blockedIds.value.has(key) ||
        blockedUsers.value.has(key)
      );
    };

    /** 行用户是否已屏蔽 */
    const isBlockedUser = (row: DanmakuListRow): boolean => {
      const key = keyOf(row);
      return row.blockedUser === true || blockedUsers.value.has(key);
    };

    /** 切换行选中态 */
    const toggleSelect = (key: string): void => {
      const next = new Set(selected.value);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      selected.value = next;
    };

    /** 清空选中 */
    const clearSelection = (): void => {
      selected.value = new Set<string>();
    };

    /** 已选中的行 */
    const selectedRows = (): DanmakuListRow[] =>
      sortedRows().filter((row) => selected.value.has(keyOf(row)));

    /** 批量屏蔽选中行 */
    const batchBlock = (): void => {
      const chosen = selectedRows();
      const next = new Set(blockedIds.value);
      for (const row of chosen) next.add(keyOf(row));
      blockedIds.value = next;
      props.handlers?.onBatchBlock?.(chosen);
      clearSelection();
    };

    /** 屏蔽 / 取消屏蔽用户 */
    const toggleBlockUser = (row: DanmakuListRow): void => {
      const key = keyOf(row);
      const next = new Set(blockedUsers.value);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      blockedUsers.value = next;
      props.handlers?.onBlockUser?.(row);
    };

    /** 行点击：撤回 / 屏蔽 / 举报 / 选中 / 跳转 */
    const handleRowClick = (row: DanmakuListRow, event: MouseEvent): void => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const action = target?.dataset?.action;
      if (action === "recall") {
        event.stopPropagation();
        props.handlers?.onRecall?.(row);
        return;
      }
      if (action === "block") {
        event.stopPropagation();
        toggleBlockUser(row);
        return;
      }
      if (action === "report") {
        event.stopPropagation();
        props.handlers?.onReport?.(row);
        return;
      }
      if (props.selectable === true || event.ctrlKey || event.metaKey) {
        toggleSelect(keyOf(row));
        return;
      }
      props.handlers?.onSeek?.(row.stime, row);
    };

    // ============================================
    // 折叠 / 下拉 / 菜单
    // ============================================

    /** 折叠组件 API（程序化展开 / 折叠） */
    let collapseApi: LuiCollapseApi | null = null;

    /** 设置展开态（组件库 Collapse 统一维护展开信号） */
    const setExpanded = (expanded: boolean): void => {
      if (collapseApi === null) {
        folded.value = !expanded;
        props.handlers?.onFoldChange?.(expanded);
        return;
      }
      if (expanded) collapseApi.unfold();
      else collapseApi.fold();
    };

    /** 切换菜单面板 */
    const switchMenu = (next: DanmakuMenu): void => {
      menu.value = next;
      if (folded.value) setExpanded(true);
      if (next !== "LIST") datePickerOpen.value = false;
      advDialogOpen.value = next === "ADV" && isLoggedIn();
      props.handlers?.onPanelChange?.(next);
    };

    /** 重试定时器 id */
    let retryTimer = 0;

    /** 装填失败点击重试 */
    const retryLoad = (): void => {
      loadingState.value = 0;
      props.handlers?.onLoadRetry?.();
      retryTimer = window.setTimeout(() => {
        loadingState.value = 1;
      }, 900);
    };

    // ============================================
    // 查看历史弹幕 / 日期选择器
    // ============================================

    /** 日期选择器是否已初始化视图月份 */
    const pickerInited = signal<boolean>(false);
    /** 当前视图年 */
    const viewYear = signal<number>(nowDate().year);
    /** 当前视图月（0-11） */
    const viewMonth = signal<number>(nowDate().month);

    /**
     * 历史可用日期集合
     *
     * 优先级：显式 props.historyDates > 当前弹幕数据中出现过的发送日期 >
     * 内置演示日期。真实数据源接入后日期选择器直接可用，无需额外配置。
     */
    const historyDateSet = (): ReadonlySet<string> => {
      if (props.historyDates !== undefined) {
        return new Set(props.historyDates);
      }
      const dates = new Set<string>();
      for (const row of rows()) {
        if (row.dateKey !== undefined) dates.add(row.dateKey);
      }
      return dates.size > 0 ? dates : new Set(DEFAULT_HISTORY_DATES);
    };

    /** 打开 / 关闭日期选择器 */
    const openDatePicker = (): void => {
      if (!isLoggedIn()) return;
      if (!pickerInited.value) {
        const today = nowDate();
        // 默认定位到「最近一个存在历史弹幕的月份」：
        // 直接打开当前月时，若该月没有任何可用日期，选择器会是一片空白，
        // 用户无从下手（默认演示数据也集中在更早的月份）。
        const todayKey = formatDateKey(today.year, today.month, today.day);
        const latestAvailable = [...historyDateSet()]
          .filter((key: string): boolean => key <= todayKey)
          .sort()
          .pop();
        if (latestAvailable !== undefined) {
          viewYear.value = Number(latestAvailable.slice(0, 4));
          viewMonth.value = Number(latestAvailable.slice(5, 7)) - 1;
        } else {
          viewYear.value = today.year;
          viewMonth.value = today.month;
        }
        pickerInited.value = true;
      }
      datePickerOpen.value = !datePickerOpen.value;
    };

    /** 上一个月 */
    const prevMonth = (): void => {
      if (viewMonth.value === 0) {
        viewMonth.value = 11;
        viewYear.value = viewYear.value - 1;
      } else {
        viewMonth.value = viewMonth.value - 1;
      }
    };

    /** 下一个月是否禁用 */
    const nextDisabled = (): boolean => {
      const today = nowDate();
      return (
        viewYear.value > today.year ||
        (viewYear.value === today.year && viewMonth.value >= today.month)
      );
    };

    /** 下一个月 */
    const nextMonth = (): void => {
      if (nextDisabled()) return;
      if (viewMonth.value === 11) {
        viewMonth.value = 0;
        viewYear.value = viewYear.value + 1;
      } else {
        viewMonth.value = viewMonth.value + 1;
      }
    };

    /** 日历单元格 */
    interface CalendarCell {
      /** 日期数字（空串 = 占位格） */
      day: number | "";
      /** yyyy-MM-dd */
      key: string;
      /** 是否可点击 */
      enabled: boolean;
    }

    /** 日历单元格列表（读取视图年月 / 历史日期 / 选中日期） */
    const calendarCells = (): CalendarCell[] => {
      const year = viewYear.value;
      const month = viewMonth.value;
      const days = new Date(year, month + 1, 0).getDate();
      const firstPos = new Date(year, month, 1).getDay();
      const today = nowDate();
      const todayTs = new Date(today.year, today.month, today.day).getTime();
      const available = historyDateSet();
      const cells: CalendarCell[] = [];
      for (let index = 0; index < firstPos; index += 1) {
        cells.push({ day: "", key: `blank-${index}`, enabled: false });
      }
      for (let day = 1; day <= days; day += 1) {
        const key = formatDateKey(year, month, day);
        const ts = new Date(year, month, day).getTime();
        cells.push({ day, key, enabled: available.has(key) && ts <= todayTs });
      }
      return cells;
    };

    /** 选择历史日期 */
    const chooseDate = (key: string, enabled: boolean): void => {
      if (!enabled) return;
      selectedDateKey.value = key;
      datePickerOpen.value = false;
      longListApi?.scrollToTop();
      props.handlers?.onHistoryDate?.(key);
    };

    /** 日期选择器 DOM */
    let pickerEl: HTMLDivElement | null = null;

    /** 点击外部 / Esc 关闭日期选择器 */
    const handleDocumentDown = (event: MouseEvent): void => {
      if (!datePickerOpen.value) return;
      const target = event.target instanceof Node ? event.target : null;
      if (pickerEl !== null && target !== null && pickerEl.contains(target)) {
        return;
      }
      if (
        target instanceof Element &&
        target.closest(".nova-player-dm-btn-history") !== null
      ) {
        return;
      }
      datePickerOpen.value = false;
    };

    /** Esc 关闭日期选择器 */
    const handleDocumentKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") datePickerOpen.value = false;
    };

    // ============================================
    // 屏蔽设定面板
    // ============================================

    /** 屏蔽列表开关 */
    const blockEnabled = signal<boolean>(true);
    /** 当前屏蔽 tab */
    const blockTab = signal<BlockTab>("text");
    /** 屏蔽词输入框内容 */
    const blockInput = signal<string>("");
    /** 屏蔽词列表 */
    const blockWords = signal<BlockWordItem[]>([]);
    /** 屏蔽词自增 seed */
    const wordSeed = signal<number>(1);
    /** 屏蔽词输入框 DOM */
    let blockInputEl: HTMLInputElement | null = null;

    /** 提交屏蔽词变更 */
    const emitBlockWords = (next: BlockWordItem[]): void => {
      blockWords.value = next;
      props.handlers?.onBlockWordsChange?.(next);
    };

    /** 添加屏蔽词 */
    const addBlockWord = (): void => {
      const value = blockInput.value.trim();
      if (!value) return;
      const key = `${Date.now()}-${wordSeed.value}`;
      wordSeed.value = wordSeed.value + 1;
      emitBlockWords([
        ...blockWords.value,
        { id: key, value, enabled: true, tab: blockTab.value },
      ]);
      blockInput.value = "";
      if (blockInputEl !== null) blockInputEl.value = "";
    };

    /** 删除屏蔽词 */
    const removeBlockWord = (id: number | string): void => {
      emitBlockWords(blockWords.value.filter((word) => word.id !== id));
    };

    /** 切换屏蔽词启用状态 */
    const toggleBlockWord = (id: number | string): void => {
      emitBlockWords(
        blockWords.value.map((word) =>
          word.id === id ? { ...word, enabled: !word.enabled } : word,
        ),
      );
    };

    /** 当前 tab 的屏蔽词 */
    const tabWords = (): BlockWordItem[] =>
      blockWords.value.filter((word) => word.tab === blockTab.value);

    /** 屏蔽 tab 定义（labelKey 走 i18n） */
    const blockTabs: ReadonlyArray<BlockTabItem> = [
      { key: "text", labelKey: KEYS.blockText },
      { key: "regex", labelKey: KEYS.blockRegex },
      { key: "user", labelKey: KEYS.blockUserTab },
    ];

    // ============================================
    // 高级弹幕面板
    // ============================================

    /** 高级弹幕表单状态 */
    const advForm = signal<AdvDanmakuForm>({ ...DEFAULT_ADV_FORM });

    /** 组件库 ColorPicker / Select 的受控同步 API */
    let colorPickerApi: { setValue: (color: string) => void } | null = null;
    let fontSelectApi: { setValue: (value: string | number) => void } | null = null;

    /** 当前表单值 */
    const adv = (): AdvDanmakuForm => advForm.value;

    /** 局部更新表单 */
    const patchAdv = (patch: Partial<AdvDanmakuForm>): void => {
      advForm.value = { ...advForm.value, ...patch };
    };

    /** 写入高级弹幕数值字段（数值字段值均为字符串） */
    const setAdvValue = (field: AdvNumberField, value: string): void => {
      advForm.value = { ...advForm.value, [field]: value };
    };

    /** 生成步进处理器 */
    const stepFor = (
      delta: number,
      min: number,
      max: number,
      step: number,
      field: AdvNumberField,
    ): (() => void) => {
      return (): void => {
        const raw = String(adv()[field]);
        setAdvValue(field, bumpValue(raw, delta, min, max, step));
      };
    };

    /** 渲染数字步进器 */
    const renderSpinner = (
      field: AdvNumberField,
      min: number,
      max: number,
      step: number,
    ): VNode =>
      h(NumberSpinner, {
        value: (): string => String(adv()[field]),
        min,
        max,
        step,
        dataKey: field,
        stepUp: stepFor(1, min, max, step, field),
        stepDown: stepFor(-1, min, max, step, field),
        onInput: (value: string): void => {
          setAdvValue(field, value);
        },
      });

    /** 组件库正文 / 出现时间输入框 API */
    let advTextApi: {
      setValue: (value: string) => void;
      getValue: () => string;
    } | null = null;
    let advShowtimeApi: {
      setValue: (value: string) => void;
      getValue: () => string;
    } | null = null;

    /** 表单值变化时同步组件库控件 */
    onEffect(lifecycle, () => {
      const form = advForm.value;
      if (advTextApi !== null && advTextApi.getValue() !== form.text) {
        advTextApi.setValue(form.text);
      }
      if (
        advShowtimeApi !== null &&
        advShowtimeApi.getValue() !== form.showtime
      ) {
        advShowtimeApi.setValue(form.showtime);
      }
      colorPickerApi?.setValue(form.color);
      fontSelectApi?.setValue(form.fontFamily);
    });

    // ============================================
    // 屏蔽设定 / 高级弹幕面板滚动
    // ============================================

    /** 屏蔽面板滚动偏移 */
    const blockScroll = signal<number>(0);
    /** 屏蔽面板内容高度 */
    const blockContentHeight = signal<number>(0);
    /** 屏蔽面板内容 DOM */
    let blockAreaEl: HTMLDivElement | null = null;
    /** 屏蔽面板最大滚动距离 */
    const blockMaxScroll = (): number =>
      Math.max(0, blockContentHeight.value - bodyHeight());

    /** 高级面板滚动偏移 */
    const advScroll = signal<number>(0);
    /** 高级面板内容高度 */
    const advContentHeight = signal<number>(0);
    /** 高级面板内容 DOM */
    let advAreaEl: HTMLDivElement | null = null;
    /** 高级面板最大滚动距离 */
    const advMaxScroll = (): number =>
      Math.max(0, advContentHeight.value - bodyHeight());

    /** ResizeObserver 清理函数列表 */
    const observerDisposers: Array<() => void> = [];

    /** 观察内容高度（面板滚动条计算） */
    const observeContent = (
      getElement: () => HTMLElement | null,
      setHeight: (value: number) => void,
    ): void => {
      const element = getElement();
      if (element === null || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver((): void => {
        setHeight(element.offsetHeight);
      });
      observer.observe(element);
      setHeight(element.offsetHeight);
      observerDisposers.push(() => observer.disconnect());
    };

    /** 面板滚动条滑块高度 */
    const paneThumbHeight = (content: number): number => {
      const viewport = bodyHeight();
      if (viewport <= 0) return 0;
      return Math.max(
        20,
        viewport * Math.min(1, viewport / Math.max(1, content)),
      );
    };

    /** 面板滚动条滑块偏移 */
    const paneThumbTop = (
      offset: number,
      max: number,
      content: number,
    ): number => {
      if (max <= 0) return 0;
      const viewport = bodyHeight();
      const thumb = paneThumbHeight(content);
      return (offset / max) * Math.max(0, viewport - thumb);
    };

    // ============================================
    // 面板片段：折叠 header
    // ============================================

    /**
     * 面板切换下拉（组件库 Collapse 的 header 插槽内容）
     * 三点图标点击展开下拉；下拉自身阻止冒泡，避免触发折叠
     */
    const renderFilter = (): VNode =>
      h(
        "div",
        { class: "nova-player-filter" },
        h(LuiDropdown, {
          items: [
            { value: "LIST", name: t(KEYS.listTitle) },
            { value: "BLOCK", name: t(KEYS.blockMenu) },
            { value: "ADV", name: t(KEYS.advMenu) },
          ],
          value: menu.value,
          icon: DropdownIcon,
          onChange: (value: string | number): void => {
            switchMenu(
              value === "BLOCK" ? "BLOCK" : value === "ADV" ? "ADV" : "LIST",
            );
          },
        }),
      );

    // ============================================
    // 面板片段：弹幕列表
    // ============================================

    /**
     * 渲染单条弹幕行内容（组件库 LongList 提供 li 容器与行高 / 定位）
     * @param getRow - 取当前行数据（虚拟窗口末尾槽位可能为空）
     * @param getIndex - 取当前行索引（data-index，随数据增删/排序响应式更新）
     */
    const renderRowContent = (
      getRow: () => DanmakuListRow | undefined,
      getIndex: () => number,
    ): VNode => {
      /** 当前行（虚拟窗口末尾槽位可能为空） */
      const currentRow = (): DanmakuListRow | undefined => getRow();
      /** 行内容类（屏蔽 / 选中态由信号驱动） */
      const rowDivClass = (): string => {
        const row = currentRow();
        if (row === undefined) return "dm-info-row";
        const classes = ["dm-info-row"];
        if (isBlocked(row)) classes.push("dm-info-row-block");
        if (selected.value.has(keyOf(row))) classes.push("dm-info-row-selected");
        return classes.join(" ");
      };
      /** 屏蔽按钮类（用户屏蔽态由信号驱动） */
      const blockBtnClass = (): string => {
        const row = currentRow();
        return `dm-info-block-btn${
          row !== undefined && isBlockedUser(row) ? " dm-info-blocked" : ""
        }`;
      };
      /** 是否本人发送（响应式：本人行只渲染撤回，不渲染屏蔽 / 举报） */
      const isOwnRow = (): boolean => currentRow()?.own === true;
      /**
       * 撤回按钮（仅本人弹幕行展示）
       * 类名与样式同 dm-info-block-btn 家族，仅类名不同；data-action=recall
       * 由行点击统一派发，插件侧再转发给外部数据源做删除。
       */
      const recallBtnNode = h(
        "span",
        {
          class: "dm-info-recall-btn",
          "data-action": "recall",
          "data-index": getIndex(),
        },
        t(KEYS.recall),
      );
      /** 他人弹幕行的操作按钮：屏蔽用户 + 举报（本人行不渲染） */
      const blockAndReportNodes = h(
        "fragment",
        {},
        h(
          "span",
          {
            "data-action": "block",
            class: blockBtnClass(),
            "data-index": getIndex(),
          },
          (): string => {
            const row = currentRow();
            return row !== undefined && isBlockedUser(row)
              ? t(KEYS.cancelBlockUser)
              : t(KEYS.blockUser);
          },
        ),
        h(
          "span",
          {
            class: "dm-info-report-btn nova-player-db-btn",
            "data-action": "report",
            "data-index": getIndex(),
          },
          t(KEYS.report),
        ),
      );
      return h(
        "div",
        {
          "data-index": getIndex(),
          onClick: (event: MouseEvent): void => {
            const row = currentRow();
            if (row !== undefined) handleRowClick(row, event);
          },
          class: rowDivClass(),
          "data-special-danmu-text": t(KEYS.specialDanmaku),
          "data-subtitle-danmu-text": t(KEYS.subtitleDanmaku),
          "data-blocked-text": t(KEYS.blockedDanmaku),
          "data-deleting-text": t(KEYS.deletingDanmaku),
          "data-bas-danmu-text": t(KEYS.basDanmaku),
        },
        h("span", { class: "dm-info-time" }, () => currentRow()?.time ?? ""),
        h(
          "span",
          {
            class: "dm-info-dm",
            title: currentRow()?.text ?? "",
            "data-index": getIndex(),
          },
          () => currentRow()?.text ?? "",
        ),
        h("span", { class: "dm-info-date" }, (): string => {
          const row = currentRow();
          return row === undefined || row.date === ""
            ? t(KEYS.unknownDate)
            : row.date;
        }),
        // 本人弹幕 → 撤回；他人弹幕 → 屏蔽 + 举报（Show 按行身份切换）
        h(
          Show,
          { when: isOwnRow, fallback: blockAndReportNodes },
          recallBtnNode,
        ),
      );
    };

    /**
     * 渲染指定槽位的弹幕行（LongList renderItem）
     * 槽位固定，数据行与 data-index 随窗口滚动动态求值
     */
    const renderRow = (getIndex: () => number): VNode =>
      renderRowContent(() => sortedRows()[getIndex()], getIndex);

    /** 渲染加载状态覆盖层 */
    const renderLoadStatus = (): VNode =>
      h(
        "div",
        {
          class: `nova-player-dm-load-status${
            loadingState.value === 2 ? " nova-player-dm-close" : ""
          }`,
          style: `height: ${listHeight()}px; line-height: ${listHeight()}px;`,
        },
        h(
          Show,
          {
            when: (): boolean => loadingState.value === 2,
            fallback: h(
              Show,
              { when: (): boolean => loadingState.value === 0 },
              t(KEYS.loading),
            ),
          },
          t(KEYS.loadFailed),
          " ",
          h(
            "span",
            { class: "nova-player-reset", onClick: retryLoad },
            t(KEYS.retry),
          ),
        ),
      );

    /** 渲染日期选择器 */
    const renderDatePicker = (): VNode =>
      h(
        "div",
        {
          ref: (el: unknown): void => {
            if (!(el instanceof HTMLDivElement)) return;
            pickerEl = el;
          },
          style: { bottom: "40px" },
          onClick: (event: MouseEvent): void => event.stopPropagation(),
          class: `nova-player-date-picker${
            datePickerOpen.value ? " nova-player-show" : ""
          }`,
        },
        h(
          "div",
          { class: "nova-player-date-picker-header" },
          h(
            "span",
            {
              "data-action": "prev",
              class: "nova-player-date-picker-btn btn-prev",
              onClick: prevMonth,
            },
            DatePrevIcon(),
          ),
          h(
            "span",
            {
              "data-action": "next",
              onClick: nextMonth,
              class: `nova-player-date-picker-btn btn-next${
                nextDisabled() ? " nova-player-disabled" : ""
              }`,
            },
            DateNextIcon(),
          ),
          h(
            "span",
            { class: "nova-player-date-picker-year" },
            t(KEYS.yearDisplay, { year: viewYear.value }),
          ),
          h(
            "span",
            { class: "nova-player-date-picker-month" },
            t(MONTH_KEYS[viewMonth.value] ?? MONTH_KEYS[0]),
          ),
        ),
        h(
          "div",
          { class: "nova-player-date-picker-body" },
          h(
            "div",
            { class: "nova-player-date-picker-week" },
            h(For, {
              each: WEEK_KEYS,
              key: (week: string): string => week,
              render: (week: string): VNode =>
                h("span", { class: "nova-player-date-picker-day" }, t(week)),
            }),
          ),
          h(
            "div",
            { class: "nova-player-date-picker-day-content" },
            h(For, {
              each: () => calendarCells(),
              key: (cell: CalendarCell): string => cell.key,
              render: (cell: CalendarCell): VNode => renderCalendarCell(cell),
            }),
          ),
        ),
      );

    /** 渲染日历单元格 */
    const renderCalendarCell = (cell: CalendarCell): VNode => {
      const activeKey = (): string =>
        selectedDateKey.value ?? formatDateKey(...nowKeyParts());
      const isActive = (): boolean =>
        cell.day !== "" && cell.key === activeKey();
      const isEnabled = (): boolean => cell.day !== "" && cell.enabled;
      return h(
        "span",
        {
          class: [
            "nova-player-date-picker-day",
            isEnabled() ? "day-enable" : "",
            isActive() ? "nova-player-active" : "",
          ]
            .filter((name: string): boolean => name !== "")
            .join(" "),
          "data-timestamp":
            cell.day === ""
              ? undefined
              : String(
                  new Date(
                    viewYear.value,
                    viewMonth.value,
                    cell.day,
                  ).getTime() / 1000,
                ),
          "data-action": cell.day === "" ? undefined : "changeDay",
          onClick: (): void => {
            if (cell.day !== "") chooseDate(cell.key, cell.enabled);
          },
        },
        cell.day === "" ? "" : String(cell.day),
      );
    };

    /** 当前日期分量数组（供 formatDateKey 展开） */
    const nowKeyParts = (): [number, number, number] => {
      const today = nowDate();
      return [today.year, today.month, today.day];
    };

    /** 渲染弹幕列表面板 */
    const renderListPanel = (): VNode =>
      h(
        "div",
        {
          role: "list",
          class: `nova-player-filter-wrap nova-player-dm${
            loadingState.value === 1 ? " nova-player-hide-status" : ""
          }`,
          style: `display: ${menu.value === "LIST" ? "block" : "none"};`,
        },
        h("div", { class: "nova-player-dm-management" }),
        // 排序表头
        h(
          "div",
          {
            class: [
              "nova-player-dm-function",
              orderVisible.value && !positive.value
                ? "nova-player-order-rotate"
                : "",
              orderVisible.value && orderKey.value === "stime"
                ? "nova-player-order-stime"
                : "",
              orderVisible.value && orderKey.value === "text"
                ? "nova-player-order-text"
                : "",
              orderVisible.value && orderKey.value === "date"
                ? "nova-player-order-date"
                : "",
            ]
              .filter((name: string): boolean => name !== "")
              .join(" "),
          },
          h(
            "div",
            {
              class: "nova-player-dm-btn-time",
              "data-action": "stime",
              onClick: (): void => handleOrderClick("stime"),
            },
            h("span", { "data-action": "stime" }, t(KEYS.time)),
            h("span", { class: "nova-player-dm-btn-icon" }, SortArrowIcon()),
          ),
          h(
            "div",
            {
              class: "nova-player-dm-btn-dm",
              "data-action": "text",
              onClick: (): void => handleOrderClick("text"),
            },
            h("span", { "data-action": "text" }, t(KEYS.content)),
            h("span", { class: "nova-player-dm-number-span" }, () =>
              historyLabel(),
            ),
            h("span", { class: "nova-player-dm-btn-icon" }, SortArrowIcon()),
          ),
          h(
            "div",
            {
              class: "nova-player-dm-btn-date",
              "data-action": "date",
              onClick: (): void => handleOrderClick("date"),
            },
            h("span", { "data-action": "date" }, (): string =>
              t(KEYS.sendTime),
            ),
            h("span", { class: "nova-player-dm-btn-icon" }, SortArrowIcon()),
          ),
          // 多选操作条（选中 > 1 条时展示）
          h(
            Show,
            { when: (): boolean => selected.value.size > 1 },
            h(
              "div",
              { class: "nova-player-dm-multiple nova-player-show" },
              h(
                "div",
                { class: "nova-player-dm-multiple-title" },
                h("span", {}, t(KEYS.selected)),
                h("span", { class: "nova-player-dm-multiple-number" }, () =>
                  String(selected.value.size),
                ),
                h("span", {}, t(KEYS.itemUnit)),
              ),
              h(
                "div",
                {
                  class: "nova-player-dm-multiple-cancel",
                  "data-action": "cancel",
                  onClick: clearSelection,
                },
                t(KEYS.deselect),
              ),
              h(
                "div",
                {
                  class: "nova-player-dm-multiple-submit",
                  "data-action": "block",
                  onClick: batchBlock,
                },
                t(KEYS.batchBlock),
              ),
            ),
          ),
        ),
        // 列表主体
        h(
          "div",
          { class: "nova-player-dm-wrap", style: `height: ${listHeight()}px;` },
          h(LuiLongList, {
            className: "nova-player-dm-container",
            listHeight: listHeight(),
            itemHeight: ROW_HEIGHT,
            count: sortedRows().length,
            virtual: true,
            renderItem: (row) => renderRow(row.getIndex),
            onLongListMounted: (api: LuiLongListApi): void => {
              longListApi = api;
            },
          }),
          renderLoadStatus(),
        ),
        // 空容器（源 DOM 保留结构，预留弹幕子面板位）
        h(
          "div",
          { class: "nova-player-dm-wrap-child" },
          h("div", { class: "nova-player-dm-container" }),
        ),
        // 底部：查看历史弹幕 + 日期选择器
        h(
          "div",
          { class: "nova-player-dm-btn-footer" },
          h(
            "div",
            {
              onClick: openDatePicker,
              class: `nova-player-dm-btn-history${isLoggedIn() ? "" : " nova-player-disable"}`,
            },
            t(KEYS.viewHistory),
            renderDatePicker(),
          ),
        ),
      );

    // ============================================
    // 面板片段：屏蔽设定
    // ============================================

    /** 渲染屏蔽设定面板 */
    const renderBlockPanel = (): VNode =>
      h(
        "div",
        {
          role: "block",
          onWheel: (event: WheelEvent): void => {
            if (blockMaxScroll() <= 0) return;
            event.preventDefault();
            blockScroll.value = Math.max(
              0,
              Math.min(blockMaxScroll(), blockScroll.value + event.deltaY),
            );
          },
          class: [
            "nova-player-filter-wrap nova-player-block nova-player-bscrollbar",
            isLoggedIn() ? "" : "nova-player-unlogin",
            blockEnabled.value ? "" : "nova-player-hide",
          ]
            .filter((name: string): boolean => name !== "")
            .join(" "),
          style: `display: ${menu.value === "BLOCK" ? "block" : "none"};`,
        },
        h(
          "div",
          {
            class: "nova-player-block-area",
            ref: (el: unknown): void => {
              if (!(el instanceof HTMLDivElement)) return;
              blockAreaEl = el;
            },
            style: `transform: translate(0px, ${-blockScroll.value}px) scale(1) translateZ(0px);`,
          },
          h(
            "div",
            { class: "nova-player-block-top" },
            h(
              "div",
              {},
              h("div", { class: "nova-player-block-label" }, (): string =>
                t(KEYS.blockList),
              ),
              h(
                "div",
                { class: "nova-player-block-switch" },
                h(LuiSwitch, {
                  value: blockEnabled.value,
                  onChange: (checked: boolean): void => {
                    blockEnabled.value = checked;
                  },
                }),
              ),
            ),
            h(
              "div",
              {
                class: "nova-player-block-sync-btn",
                "data-download-text": t(KEYS.downloadBlockList),
                "data-login-download-text": t(KEYS.loginDownloadBlockList),
                "data-downloaded-text": t(KEYS.downloadedBlockList),
              },
              h("span", { class: "nova-player-sync-icon" }, SyncIcon()),
              h("span", {}, t(KEYS.syncBlockList)),
            ),
          ),
          // 添加屏蔽词
          h(
            "div",
            { class: "nova-player-block-add" },
            h("input", {
              type: "text",
              class: "nova-player-block-add-input",
              ref: (el: unknown): void => {
                if (!(el instanceof HTMLInputElement)) return;
                blockInputEl = el;
              },
              onInput: (event: Event): void => {
                blockInput.value = inputElement(event)?.value ?? "";
              },
              onKeyDown: (event: KeyboardEvent): void => {
                if (event.key === "Enter") addBlockWord();
              },
              placeholder: t(KEYS.addPlaceholder),
            }),
            h(
              "div",
              { class: "nova-player-block-add-btn" },
              h(LuiButton, {
                type: "gray",
                text: t(KEYS.add),
                onClick: addBlockWord,
              }),
            ),
          ),
          // 屏蔽 tab（组件库 Tabs）
          h(
            "div",
            { class: "nova-player-block-tab" },
            h(LuiTabs, {
              items: blockTabs.map((tab) => ({
                value: tab.key,
                name: t(tab.labelKey),
              })),
              value: blockTab.value,
              onChange: (value: string | number): void => {
                blockTab.value = value === "regex" ? "regex" : value === "user" ? "user" : "text";
              },
              renderBody: (): VNode => h("div", {}),
            }),
          ),
          // 屏蔽词列表
          h(
            "div",
            { class: "nova-player-block-list" },
            h(
              "div",
              { class: "nova-player-block-list-function" },
              h(
                "div",
                { class: "nova-player-block-list-function-content" },
                h("span", {}, t(KEYS.content)),
                " ( ",
                h("span", { class: "nova-player-block-number" }, () =>
                  tabWords().length === 0 ? "-" : String(tabWords().length),
                ),
                " )",
              ),
              h(
                "div",
                { class: "nova-player-state-list-wrap" },
                h(
                  "div",
                  { class: "nova-player-block-list-state" },
                  t(KEYS.status),
                ),
                h(
                  "div",
                  { class: "nova-player-block-list-delete" },
                  t(KEYS.operation),
                ),
                h("div", { class: "nova-player-block-list-sync" }, (): string =>
                  t(KEYS.sync),
                ),
              ),
            ),
            h(
              "div",
              { class: "nova-player-block-list-item" },
              h(For, {
                each: () => tabWords(),
                key: (word: BlockWordItem): string =>
                  `${String(word.id)}|${word.enabled ? 1 : 0}`,
                render: (word: BlockWordItem): VNode => {
                  return h(
                    "div",
                    {
                      class: `nova-player-block-list-line${
                        word.enabled ? "" : " nova-player-disabled"
                      }`,
                    },
                    h(
                      "div",
                      {
                        class: "nova-player-block-list-content",
                        title: word.value,
                      },
                      word.value,
                    ),
                    h(
                      "div",
                      { class: "nova-player-state-list-wrap" },
                      h(
                        "div",
                        {
                          class: "nova-player-block-list-state",
                          onClick: (): void => toggleBlockWord(word.id),
                        },
                        () =>
                          word.enabled ? t(KEYS.statusOn) : t(KEYS.statusOff),
                      ),
                      h(
                        "div",
                        {
                          class: "nova-player-block-list-delete",
                          onClick: (): void => removeBlockWord(word.id),
                        },
                        TrashIcon(),
                      ),
                      h(
                        "div",
                        {
                          class: "nova-player-block-list-sync",
                          "data-sync-text": t(KEYS.syncBlockWord),
                        },
                        ListSyncIcon(),
                      ),
                    ),
                  );
                },
              }),
            ),
          ),
        ),
        // 屏蔽面板滚动条
        h(
          "div",
          {
            class: "nscroll-vertical-scrollbar",
            style: `display: ${blockMaxScroll() > 0 ? "block" : "none"};`,
          },
          h("div", {
            class: "nscroll-indicator",
            style:
              "background: rgba(0, 0, 0, 0.5); border: 1px solid rgba(255, 255, 255, 0.9); " +
              `height: ${paneThumbHeight(blockContentHeight.value)}px; ` +
              `transform: translateY(${paneThumbTop(
                blockScroll.value,
                blockMaxScroll(),
                blockContentHeight.value,
              )}px) translateZ(0px);`,
          }),
        ),
      );

    // ============================================
    // 面板片段：高级弹幕
    // ============================================

    /** 渲染高级弹幕面板 */
    const renderAdvPanel = (): VNode =>
      h(
        "div",
        {
          class: "nova-player-filter-wrap nova-player-adv-danmaku",
          onWheel: (event: WheelEvent): void => {
            if (advMaxScroll() <= 0) return;
            event.preventDefault();
            advScroll.value = Math.max(
              0,
              Math.min(advMaxScroll(), advScroll.value + event.deltaY),
            );
          },
          style: `display: ${menu.value === "ADV" ? "block" : "none"};`,
        },
        h(
          "div",
          { class: "nova-player-adv-danmaku-panel mask" },
          h(
            "div",
            {
              class: "nova-player-adv-danmaku-group-wrap",
              ref: (el: unknown): void => {
                if (!(el instanceof HTMLDivElement)) return;
                advAreaEl = el;
              },
              style: `transform: translate(0px, ${-advScroll.value}px) scale(1) translateZ(0px);`,
            },
            // 第一组：颜色 / 字体 / 旋转 / 属性
            h(
              "div",
              { class: "nova-player-adv-danmaku-group" },
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-color",
                },
                h(
                  "span",
                  { class: "nova-player-adv-danmaku-title" },
                  t(KEYS.advColor),
                ),
                h(
                  "div",
                  { class: "nova-player-adv-danmaku-color-picker" },
                  h(LuiColorPicker, {
                    value: adv().color,
                    options: ADV_COLORS.slice(),
                    onChange: (color: string): void => {
                      patchAdv({ color });
                    },
                    onColorPickerMounted: (api: {
                      setValue: (color: string) => void;
                    }) => {
                      colorPickerApi = api;
                    },
                  }),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-font",
                },
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-font-size",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advFontSize),
                  ),
                  renderSpinner("size", 10, 127, 1),
                ),
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-font-family",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advFontFamily),
                  ),
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-font-family-select" },
                    h(LuiSelect, {
                      value: adv().fontFamily,
                      items: ADV_FONT_FAMILIES.map((font) => ({
                        value: font.value,
                        name: t(font.labelKey),
                      })),
                      onChange: (value: string | number): void => {
                        patchAdv({ fontFamily: String(value) });
                      },
                      onSelectMounted: (api: {
                        setValue: (value: string | number) => void;
                      }) => {
                        fontSelectApi = api;
                      },
                    }),
                  ),
                  h(Checkbox, {
                    className: "nova-player-adv-danmaku-font-stroke",
                    checked: (): boolean => adv().stroke,
                    labelKey: KEYS.advStroke,
                    onChange: (checked: boolean): void => {
                      patchAdv({ stroke: checked });
                    },
                  }),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-rotate",
                },
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-rotateZ",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advZRotate),
                  ),
                  renderSpinner("zRotate", 0, 360, 1),
                ),
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-rotateY",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advYRotate),
                  ),
                  renderSpinner("yRotate", 0, 360, 1),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-property",
                },
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-duration",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advDuration),
                  ),
                  renderSpinner("duration", 0, 10, 0.1),
                ),
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-opacity",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advOpacity),
                  ),
                  renderSpinner("sOpacity", 0, 1, 0.01),
                  h("span", {}, "~"),
                  renderSpinner("eOpacity", 0, 1, 0.01),
                ),
              ),
            ),
            // 第二组：动画 / 运动方式 / 坐标
            h(
              "div",
              { class: "nova-player-adv-danmaku-group" },
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-animation",
                },
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-animation-time",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advATime),
                  ),
                  renderSpinner("aTime", 0, 10000, 100),
                ),
                h(
                  "div",
                  {
                    class:
                      "nova-player-adv-danmaku-group-item nova-player-adv-danmaku-animation-delay",
                  },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-title" },
                    t(KEYS.advADelay),
                  ),
                  renderSpinner("aDelay", 0, 10000, 100),
                  h(Checkbox, {
                    className: "nova-player-adv-danmaku-speedup",
                    checked: (): boolean => adv().speedup,
                    labelKey: KEYS.advSpeedup,
                    onChange: (checked: boolean): void => {
                      patchAdv({ speedup: checked });
                    },
                  }),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-animation-way",
                },
                h(
                  "span",
                  { class: "nova-player-adv-danmaku-title" },
                  t(KEYS.advWay),
                ),
                h(
                  "span",
                  {
                    class: `nova-player-adv-danmaku-btn nova-player-adv-danmaku-animation-way1${
                      adv().way === "start" ? " active" : ""
                    }`,
                  },
                  h(LuiButton, {
                    type: "small",
                    text: t(KEYS.advWayStart),
                    onClick: (): void => {
                      patchAdv({ way: "start" });
                    },
                  }),
                ),
                h(
                  "span",
                  {
                    class: `nova-player-adv-danmaku-btn nova-player-adv-danmaku-animation-way2${
                      adv().way === "path" ? " active" : ""
                    }`,
                  },
                  h(LuiButton, {
                    type: "small",
                    text: t(KEYS.advWayPath),
                    onClick: (): void => {
                      patchAdv({ way: "path" });
                    },
                  }),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-pos",
                },
                h(
                  "span",
                  { class: "nova-player-adv-danmaku-title" },
                  h("span", {}, t(KEYS.advCoordinates)),
                  h(Checkbox, {
                    className: "nova-player-adv-danmaku-pos-percent",
                    checked: (): boolean => adv().percent,
                    labelKey: KEYS.advPercent,
                    onChange: (checked: boolean): void => {
                      patchAdv({ percent: checked });
                    },
                  }),
                ),
                h(
                  "div",
                  { class: "nova-player-adv-danmaku-pos-start" },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-pos-title" },
                    t(KEYS.advStart),
                  ),
                  h("span", { class: "nova-player-adv-danmaku-pos-axis" }, "X"),
                  renderSpinner("startX", 0, 9999, 1),
                  h("span", { class: "nova-player-adv-danmaku-pos-axis" }, "Y"),
                  renderSpinner("startY", 0, 9999, 1),
                  h(
                    "span",
                    {
                      class:
                        "nova-player-adv-danmaku-btn nova-player-adv-danmaku-pos-start-follow",
                    },
                    h(LuiButton, {
                      type: "gray",
                      text: t(KEYS.advTracking),
                    }),
                  ),
                ),
                h(
                  "div",
                  { class: "nova-player-adv-danmaku-pos-end" },
                  h(
                    "span",
                    { class: "nova-player-adv-danmaku-pos-title" },
                    t(KEYS.advEnd),
                  ),
                  h("span", { class: "nova-player-adv-danmaku-pos-axis" }, "X"),
                  renderSpinner("endX", 0, 9999, 1),
                  h("span", { class: "nova-player-adv-danmaku-pos-axis" }, "Y"),
                  renderSpinner("endY", 0, 9999, 1),
                  h(
                    "span",
                    {
                      class:
                        "nova-player-adv-danmaku-btn nova-player-adv-danmaku-pos-end-follow",
                    },
                    h(LuiButton, {
                      type: "gray",
                      text: t(KEYS.advTracking),
                    }),
                  ),
                ),
              ),
            ),
            // 第三组：正文 / 出现时间 / 发送
            h(
              "div",
              { class: "nova-player-adv-danmaku-group" },
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-text",
                },
                h(
                  "span",
                  { class: "nova-player-adv-danmaku-title" },
                  t(KEYS.advBody),
                ),
                h(
                  "div",
                  { class: "nova-player-adv-danmaku-text-input" },
                  h(LuiInput, {
                    type: "textarea",
                    value: adv().text,
                    onInput: (value: string): void => {
                      patchAdv({ text: value });
                    },
                    onInputMounted: (api: {
                      setValue: (value: string) => void;
                      getValue: () => string;
                    }) => {
                      advTextApi = api;
                    },
                  }),
                ),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-showtime",
                },
                h(
                  "span",
                  { class: "nova-player-adv-danmaku-title" },
                  t(KEYS.advShowtime),
                ),
                h(
                  "div",
                  {
                    class: `nova-player-adv-danmaku-showtime-input${
                      adv().currentTime ? " nova-player-disabled" : ""
                    }`,
                  },
                  h(LuiInput, {
                    type: "text",
                    value: adv().showtime,
                    disabled: adv().currentTime,
                    onInput: (value: string): void => {
                      patchAdv({ showtime: value });
                    },
                    onInputMounted: (api: {
                      setValue: (value: string) => void;
                      getValue: () => string;
                    }) => {
                      advShowtimeApi = api;
                    },
                  }),
                ),
                h(
                  "span",
                  {
                    class: "nova-player-adv-danmaku-showtime-tip",
                    style: { display: "none" },
                  },
                  "hh:mm:ss",
                ),
                h(Checkbox, {
                  className: "nova-player-adv-danmaku-current-time",
                  checked: (): boolean => adv().currentTime,
                  labelKey: KEYS.advCurrentTime,
                  onChange: (checked: boolean): void => {
                    patchAdv({ currentTime: checked });
                  },
                }),
              ),
              h(
                "div",
                {
                  class:
                    "nova-player-adv-danmaku-group-row nova-player-adv-danmaku-send",
                },
                h(
                  "span",
                  {
                    class:
                      "nova-player-adv-danmaku-btn nova-player-adv-danmaku-send-test",
                  },
                  h(LuiButton, {
                    type: "large",
                    text: t(KEYS.advTest),
                    onClick: (): void => {
                      props.handlers?.onAdvSubmit?.(adv(), "test");
                    },
                  }),
                ),
                h(
                  "span",
                  {
                    class:
                      "nova-player-adv-danmaku-btn nova-player-adv-danmaku-send-send",
                  },
                  h(LuiButton, {
                    type: "large",
                    text: t(KEYS.advSend),
                    onClick: (): void => {
                      props.handlers?.onAdvSubmit?.(adv(), "send");
                    },
                  }),
                ),
              ),
            ),
          ),
          // 高级面板滚动条
          h(
            "div",
            {
              class: "nscroll-vertical-scrollbar",
              style: `display: ${advMaxScroll() > 0 ? "block" : "none"};`,
            },
            h("div", {
              class: "nscroll-indicator",
              style:
                "background: rgba(0, 0, 0, 0.5); border: 1px solid rgba(255, 255, 255, 0.9); " +
                `height: ${paneThumbHeight(advContentHeight.value)}px; ` +
                `transform: translateY(${paneThumbTop(
                  advScroll.value,
                  advMaxScroll(),
                  advContentHeight.value,
                )}px) translateZ(0px);`,
            }),
          ),
        ),
        // 高级弹幕付费确认弹窗
        h(
          "div",
          {
            class: "nova-player-adv-danmaku-dialog",
            style: `display: ${advDialogOpen.value ? "block" : "none"};`,
          },
          h(LuiDialog, {
            title: t(KEYS.advMenu),
            body: h(
              "div",
              { class: "nova-player-adv-danmaku-dialog-content" },
              h(
                "div",
                { class: "nova-player-adv-danmaku-dialog-text" },
                t(KEYS.advDialogText),
              ),
              h(
                "div",
                { class: "nova-player-adv-danmaku-dialog-functions" },
                h(
                  "button",
                  {
                    type: "button",
                    class: "nova-player-adv-danmaku-dialog-function",
                    onClick: (): void => {
                      advDialogOpen.value = false;
                    },
                  },
                  t(KEYS.advDialogNo),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    class: "nova-player-adv-danmaku-dialog-function",
                    onClick: (): void => {
                      advDialogOpen.value = false;
                    },
                  },
                  t(KEYS.advDialogCoin),
                ),
              ),
            ),
            closeIcon: CloseIcon,
            onClose: (): void => {
              advDialogOpen.value = false;
            },
          }),
        ),
      );

    // ============================================
    // 生命周期
    // ============================================

    /** 挂载：观察面板内容高度 + 注册全局关闭监听 */
    lifecycle.onMounted = (): void => {
      observeContent(
        () => blockAreaEl,
        (value): void => {
          blockContentHeight.value = value;
        },
      );
      observeContent(
        () => advAreaEl,
        (value): void => {
          advContentHeight.value = value;
        },
      );
      document.addEventListener("mousedown", handleDocumentDown, true);
      document.addEventListener("keydown", handleDocumentKey, true);
      // 回传视图命令 API（插件「屏蔽词」入口需要展开列表并切到屏蔽页）
      props.onMounted?.({ openMenu: switchMenu });
    };

    /** 销毁：清理监听 / 定时器 / ResizeObserver */
    lifecycle.onBeforeDestroy = (): void => {
      document.removeEventListener("mousedown", handleDocumentDown, true);
      document.removeEventListener("keydown", handleDocumentKey, true);
      window.clearTimeout(retryTimer);
      for (const dispose of observerDisposers) dispose();
      observerDisposers.length = 0;
    };

    // ============================================
    // 根节点
    // ============================================

    return h(
      "div",
      {
        "data-injector": "nova",
        class: `nova-docker nova-docker-minor${
          isLoggedIn() ? " danmaku-wrap-login" : ""
        }`,
      },
      h(
        "div",
        {
          class: `nova-player-auxiliary${
            isLoggedIn() ? "" : " nova-player-unlogin"
          }`,
          "data-revision": "1",
        },
        h(LuiCollapse, {
          className: "nova-player-collapse",
          value: !folded.value,
          bodyHeight: bodyHeight(),
          icon: CollapseArrowIcon,
          header: renderFilter(),
          body: h(
            "div",
            {
              class: `nova-player-wraplist${
                menu.value === "LIST" && loadingState.value === 0 ? " mask" : ""
              }`,
              style: `height: ${bodyHeight()}px;`,
            },
            h("div", {
              class:
                "nova-player-filter-wrap nova-player-bas-danmaku-visual nova-player-bscrollbar",
            }),
            renderListPanel(),
            renderBlockPanel(),
            renderAdvPanel(),
            h("div", {
              class: "nova-player-setting",
              style: { display: "none" },
            }),
          ),
          onChange: (open: boolean): void => {
            folded.value = !open;
            props.handlers?.onFoldChange?.(open);
          },
          onCollapseMounted: (api: LuiCollapseApi): void => {
            collapseApi = api;
          },
        }),
        h("ul", { class: "nova-player-contextmenu nova-player-white" }),
      ),
    );
  },
);

// ============================================
// 挂载 / 卸载
// ============================================

/**
 * 把弹幕列表视图挂载到指定容器
 *
 * 数据经 signal 传入组件：setList 只写 signal，视图内部 diff 后精准更新，
 * 无需重建组件（卸载由 dispose 统一 destroy）。
 *
 * @param container - 挂载容器（插件会追加 .danmaku-wrap 样式作用域类）
 * @param list - 初始播放器弹幕列表
 * @param options - 视图配置（登录态 / 高度 / 交互回调）
 * @returns 列表挂载句柄（setList / dispose）
 */
export function mountDanmakuListView(
  container: HTMLElement,
  list: readonly PlayerDanmakuItem[],
  options?: {
    loggedIn?: boolean;
    height?: number;
    historyDates?: readonly string[];
    handlers?: DanmakuListProps["handlers"];
    /** 挂载完成回调（回传视图命令 API） */
    onMounted?: DanmakuListProps["onMounted"];
  },
): DanmakuListViewHandle {
  /** 响应式数据源（插件 updateList 写它，视图自动更新） */
  const rowsSignal = signal<DanmakuListRow[]>(toListRows(list));

  /** 响应式高度源（插件 setListHeight 写它，panelHeight 派生自动重算） */
  const heightSignal = signal<number | undefined>(options?.height);

  /** 视图命令 API（挂载完成回传，handle.openMenu 转发） */
  let listApi: { openMenu: (menu: DanmakuMenu) => void } | null = null;

  /** 视图 VNode（dispose 时 destroy） */
  const vnode = h(DanmakuList, {
    rows: rowsSignal,
    loggedIn: options?.loggedIn ?? false,
    height: heightSignal,
    historyDates: options?.historyDates,
    handlers: options?.handlers,
    onMounted: (api): void => {
      listApi = api;
      options?.onMounted?.(api);
    },
  });

  mount(vnode, container);

  return {
    setList(next: readonly PlayerDanmakuItem[]): void {
      rowsSignal.value = toListRows(next);
    },
    setHeight(height: number): void {
      heightSignal.value = height;
    },
    openMenu(menu: DanmakuMenu): void {
      listApi?.openMenu(menu);
    },
    dispose(): void {
      destroy(vnode);
    },
  };
}

export type {
  DanmakuListHandlers,
  DanmakuListProps,
  DanmakuListRow,
  DanmakuListViewHandle,
} from "./types";
