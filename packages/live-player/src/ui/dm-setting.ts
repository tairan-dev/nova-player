/**
 * 弹幕设置面板（根元素内部 DOM，非独立 Web Component）。
 *
 * 结构与交互对齐点播播放器 DmSetting 面板，并按直播场景精简：
 * - 第一页：显示区域、弹幕密度、不透明度、字体大小、弹幕速度、
 *   弹幕随屏幕缩放 / 智能防挡、高级设置；
 * - 第二页：更多弹幕设置（返回）、弹幕字体 + 粗体、字色、描边类型、恢复默认。
 *
 * 控件结构统一由 `@themelios/ui` 渲染（Progress / Checkbox / Radio / Select /
 * ColorPicker / Button）；组件库控件非受控，这里通过 lifecyle effect 把
 * 设置信号整体回推到各控件 API，保证「恢复默认」等外部替换能同步回显。
 */

import { computed, defineComponent, h, onEffect } from '@themelios/framework/core';
import type { ReadonlySignal } from '@themelios/framework/core';
import type { ComponentLifecycle } from '@themelios/framework/types';
import type { NovaDanmakuSetting, NovaDanmakuStroke } from '../types';
import type { VNode } from '@themelios/framework/types';
import { t } from '@themelios/framework/core';
import {
  Button as LuiButton,
  ColorPicker as LuiColorPicker,
  Panel as LuiPanel,
  Radio as LuiRadio,
  Select as LuiSelect,
  SvgIcon,
  Tip as LuiTip,
} from '@themelios/ui';
import type {
  CheckboxApi,
  ColorPickerApi,
  PanelApi,
  ProgressApi,
  RadioApi,
  SelectApi,
  TipApi,
} from '@themelios/ui';
import { reactive } from './helpers';
import { arrowLeftIcon, arrowRightIcon } from '../icons';
import { Checkbox, Segmented, Slider } from './controls';

/** 字体候选。*/
const FONT_FAMILIES: ReadonlyArray<{ labelKey: string; value: string }> = [
  { labelKey: 'livePlayer.dmSetting.font.simhei', value: "SimHei, 'Microsoft JhengHei'" },
  { labelKey: 'livePlayer.dmSetting.font.simsun', value: 'SimSun' },
  { labelKey: 'livePlayer.dmSetting.font.newsimsun', value: 'NSimSun' },
  { labelKey: 'livePlayer.dmSetting.font.fangsong', value: 'FangSong' },
  { labelKey: 'livePlayer.dmSetting.font.msyh', value: "'Microsoft YaHei'" },
  { labelKey: 'livePlayer.dmSetting.font.msyhLight', value: "'Microsoft Yahei UI Light'" },
  { labelKey: 'livePlayer.dmSetting.font.notoDemi', value: "'Noto Sans CJK SC DemiLight'" },
  { labelKey: 'livePlayer.dmSetting.font.notoRegular', value: "'Noto Sans CJK SC Regular'" },
];

/** 字色候选（与直播发送弹幕常用色一致）。 */
const COLOR_PRESETS: ReadonlyArray<string> = [
  '#FFFFFF',
  '#FF6699',
  '#FFD5A2',
  '#FFE066',
  '#7ED321',
  '#00AEEC',
  '#B57CFF',
  '#FF5C5C',
];

/** 把业务值域映射到组件库 Progress 的 0-100。 */
const toPercent = (value: number, min: number, max: number): number =>
  max === min ? 0 : ((value - min) / (max - min)) * 100;

/** 显示区域：25-100。*/
const areaPercent = (area: number): number => toPercent(area, 25, 100);
/** 不透明度：20-100。*/
const opacityPercent = (opacity: number): number => toPercent(Math.round(opacity * 100), 20, 100);
/** 字号：50-200（百分比）。*/
const fontsizePercent = (fontsize: number): number =>
  toPercent(Math.round((fontsize / 25) * 100), 50, 200);
/** 速度：1-10。*/
const speedPercent = (speed: number): number => toPercent(speed, 1, 10);

export interface DmSettingPanelProps {
  /** 当前设置（getter：在 effect / computed 中读取可建立依赖）。*/
  setting: () => NovaDanmakuSetting;
  /** 当前页（0 主面板 / 1 更多设置）。*/
  page: () => number;
  /** 是否显示。*/
  visible: () => boolean;
  /** 切换页面。*/
  setPage: (page: number) => void;
  /** 设置变化。*/
  onChange: (patch: Partial<NovaDanmakuSetting>) => void;
  /** 恢复默认。*/
  onReset: () => void;
  /** 鼠标进入面板（保持打开）。*/
  onPointerEnter: () => void;
  /** 鼠标离开面板（延迟关闭）。*/
  onPointerLeave: () => void;
  /** 面板内部交互（固定面板，不因鼠标离开关闭）。*/
  onPin: () => void;
}

/** 密度选项。*/
const DENSITY_OPTIONS: ReadonlyArray<{ value: number; labelKey: string }> = [
  { value: 0.5, labelKey: 'livePlayer.dmSetting.densityNormal' },
  { value: 0.8, labelKey: 'livePlayer.dmSetting.densityMore' },
  { value: 1, labelKey: 'livePlayer.dmSetting.densityOverlap' },
];

/** 弹幕设置面板。*/
export const DmSettingPanel = defineComponent<DmSettingPanelProps>(
  (props: DmSettingPanelProps, lifecycle: ComponentLifecycle): VNode => {
    const fontSizeValue = computed((): number => Math.round((props.setting().fontsize / 25) * 100));
    const densityValue = computed((): number =>
      props.setting().density >= 0.9 ? 1 : props.setting().density >= 0.7 ? 0.8 : 0.5,
    );

    const sliderApis: {
      area: ProgressApi | null;
      opacity: ProgressApi | null;
      fontsize: ProgressApi | null;
      speed: ProgressApi | null;
    } = { area: null, opacity: null, fontsize: null, speed: null };
    const checkboxApis: {
      autoScale: CheckboxApi | null;
      mask: CheckboxApi | null;
      bold: CheckboxApi | null;
    } = { autoScale: null, mask: null, bold: null };
    let densityApi: RadioApi | null = null;
    let strokeApi: RadioApi | null = null;
    let fontApi: SelectApi | null = null;
    let colorApi: ColorPickerApi | null = null;
    let panelApi: PanelApi | null = null;

    /**
     * 面板浮层提示 API：智能防挡 checkbox / 高级箭头的 hover tip、
     * 同步屏蔽词按钮 toast 共用一个 <LuiTip> 组件（同时只显示一条）。
     * 组件声明在本面板 VNode 树内，挂载后回填，随面板一起挂载 / 销毁；
     * 不挂 body、不挂控制条，只借用控制栏 tip 的过渡动画。
     */
    let tipApi: TipApi | null = null;

    /**
     * 气泡水平 clamp 的边界：取真正的面板外框 .lui-panel-wrap（翻页会改宽），
     * 保证气泡左右不越出当前面板并留白；取不到再退回弹幕设置根容器。
     */
    const tipBoundary = (anchor: HTMLElement): HTMLElement | null =>
      anchor.closest<HTMLElement>('.lui-panel-wrap') ??
      anchor.closest<HTMLElement>('.nova-live-player-dm-setting-box') ??
      anchor.closest<HTMLElement>('.nova-live-player-dm-setting-panel');

    // 设置整体替换（恢复默认 / 外部 API）时把新值回推到非受控控件
    onEffect(lifecycle, (): void => {
      const setting = props.setting();
      panelApi?.setValue(props.page());
      sliderApis.area?.setValue(areaPercent(setting.area));
      sliderApis.opacity?.setValue(opacityPercent(setting.opacity));
      sliderApis.fontsize?.setValue(fontsizePercent(setting.fontsize));
      sliderApis.speed?.setValue(speedPercent(setting.speed));
      checkboxApis.autoScale?.setValue(setting.autoScale);
      checkboxApis.mask?.setValue(setting.mask);
      checkboxApis.bold?.setValue(setting.bold);
      densityApi?.setValue(densityValue.value);
      strokeApi?.setValue(setting.fontBorder);
      fontApi?.setValue(setting.fontFamily);
      colorApi?.setValue(setting.color);
    });

    const advanced = (): VNode =>
      h(
        'button',
        {
          type: 'button',
          class: 'nova-live-player-dm-setting-advanced',
          onClick: (): void => {
            props.setPage(1);
          },
        },
        h('span', {}, t('livePlayer.dmSetting.advanced')),
        // 高级设置箭头：唯一保留向下的 tip（用户约定：其余一律向上）。
        // 事件绑在箭头包裹节点自身，锚点即该节点，气泡 clamp 到弹幕面板。
        h(
          'span',
          {
            class: 'nova-live-player-dm-setting-arrow-tip-anchor',
            onMouseenter: (event: MouseEvent): void => {
              const anchor = event.currentTarget;
              if (!(anchor instanceof HTMLElement)) return;
              tipApi?.show(anchor, t('livePlayer.tooltip.special_more'), {
                placement: 'bottom',
                boundary: tipBoundary(anchor),
              });
            },
            onMouseleave: (): void => tipApi?.hide(),
          },
          h(SvgIcon, { className: 'nova-live-player-dm-setting-arrow', markup: arrowRightIcon() }),
        ),
      );

    const back = (): VNode =>
      h(
        'button',
        {
          type: 'button',
          class: 'nova-live-player-dm-setting-back',
          onClick: (): void => {
            props.setPage(0);
          },
        },
        h(SvgIcon, { className: 'nova-live-player-dm-setting-arrow', markup: arrowLeftIcon() }),
        h('span', {}, t('livePlayer.dmSetting.more')),
      );

    const page1 = h(
      'div',
      { class: 'nova-live-player-dm-setting-page nova-live-player-dm-setting-page-main' },
      Slider({
        label: t('livePlayer.dmSetting.area'),
        value: computed((): number => props.setting().area),
        min: 25,
        max: 100,
        step: 25,
        marks: [25, 50, 75, 100],
        format: (value): string => `${value}%`,
        onChange: (value): void => props.onChange({ area: value }),
        onMounted: (api): void => {
          sliderApis.area = api;
        },
      }),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-row' },
        h('span', { class: 'nova-live-player-dm-setting-row-label' }, t('livePlayer.dmSetting.density')),
        h(
          'div',
          { class: 'nova-live-player-dm-setting-row-control' },
          Segmented<number>({
            value: densityValue,
            className: 'nova-live-player-dm-setting-density',
            options: DENSITY_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) })),
            onChange: (value): void => props.onChange({ density: value }),
            onMounted: (api): void => {
              densityApi = api;
            },
          }),
        ),
      ),
      Slider({
        label: t('livePlayer.dmSetting.opacity'),
        value: computed((): number => Math.round(props.setting().opacity * 100)),
        min: 20,
        max: 100,
        step: 5,
        format: (value): string => `${value}%`,
        onChange: (value): void => props.onChange({ opacity: value / 100 }),
        onMounted: (api): void => {
          sliderApis.opacity = api;
        },
      }),
      Slider({
        label: t('livePlayer.dmSetting.fontsize'),
        value: fontSizeValue,
        min: 50,
        max: 200,
        step: 10,
        format: (value): string => `${value}%`,
        onChange: (value): void => props.onChange({ fontsize: Math.round((25 * value) / 100) }),
        onMounted: (api): void => {
          sliderApis.fontsize = api;
        },
      }),
      Slider({
        label: t('livePlayer.dmSetting.speed'),
        value: computed((): number => props.setting().speed),
        min: 1,
        max: 10,
        step: 1,
        format: (value): string =>
          value <= 3 ? t('livePlayer.dmSetting.speedSlow') : value >= 8 ? t('livePlayer.dmSetting.speedFast') : t('livePlayer.dmSetting.speedNormal'),
        onChange: (value): void => props.onChange({ speed: value }),
        onMounted: (api): void => {
          sliderApis.speed = api;
        },
      }),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-checks' },
        Checkbox({
          label: t('livePlayer.dmSetting.autoScale'),
          checked: computed((): boolean => props.setting().autoScale),
          onChange: (checked): void => props.onChange({ autoScale: checked }),
          onMounted: (api): void => {
            checkboxApis.autoScale = api;
          },
        }),
        // 智能防挡 checkbox：hover 说明底部保留区含义，tip 默认向上。
        // 用一个 inline-flex 包裹节点承载 hover 事件与气泡锚点，不改通用 Checkbox 控件。
        h(
          'span',
          {
            class: 'nova-live-player-dm-setting-checkbox-tip-anchor',
            onMouseenter: (event: MouseEvent): void => {
              const anchor = event.currentTarget;
              if (!(anchor instanceof HTMLElement)) return;
              tipApi?.show(anchor, t('livePlayer.tooltip.smartMask'), {
                placement: 'top',
                boundary: tipBoundary(anchor),
              });
            },
            onMouseleave: (): void => tipApi?.hide(),
          },
          Checkbox({
            label: t('livePlayer.dmSetting.smartMask'),
            checked: computed((): boolean => props.setting().mask),
            onChange: (checked): void => props.onChange({ mask: checked }),
            onMounted: (api): void => {
              checkboxApis.mask = api;
            },
          }),
        ),
      ),
      advanced(),
    );

    const strokeButtonRadio = (): VNode =>
      h(LuiRadio, {
        style: 'button',
        dark: true,
        columnGap: 0,
        value: props.setting().fontBorder,
        labels: [
          { value: 'heavy' satisfies NovaDanmakuStroke, name: t('livePlayer.dmSetting.strokeHeavy') },
          { value: 'outline' satisfies NovaDanmakuStroke, name: t('livePlayer.dmSetting.strokeOutline') },
          { value: 'projection' satisfies NovaDanmakuStroke, name: t('livePlayer.dmSetting.strokeProjection') },
        ],
        onChange: (value: string | number): void => props.onChange({ fontBorder: value as NovaDanmakuStroke }),
        onRadioMounted: (api: RadioApi): void => {
          strokeApi = api;
        },
      });

    const page2 = h(
      'div',
      { class: 'nova-live-player-dm-setting-page nova-live-player-dm-setting-page-more' },
      back(),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-font-row' },
        h('div', { class: 'nova-live-player-dm-setting-font-title' }, t('livePlayer.dmSetting.font')),
        h(
          'div',
          { class: 'nova-live-player-dm-setting-font-control' },
          h(
            'div',
            { class: 'nova-live-player-dm-setting-select' },
            h(LuiSelect, {
              dark: true,
              value: props.setting().fontFamily,
              items: FONT_FAMILIES.map((font) => ({ value: font.value, name: t(font.labelKey) })),
              onChange: (value: string | number): void => props.onChange({ fontFamily: String(value) }),
              onSelectMounted: (api: SelectApi): void => {
                fontApi = api;
              },
            }),
          ),
          h(
            'div',
            { class: 'nova-live-player-dm-setting-font-bold' },
            Checkbox({
              label: t('livePlayer.dmSetting.bold'),
              checked: computed((): boolean => props.setting().bold),
              onChange: (checked): void => {
                props.onChange({ bold: checked });
              },
              onMounted: (api): void => {
                checkboxApis.bold = api;
              },
            }),
          ),
        ),
      ),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-color-block' },
        h('div', { class: 'nova-live-player-dm-setting-font-title' }, t('livePlayer.dmSetting.color')),
        h(
          'div',
          { class: 'nova-live-player-dm-setting-color-list' },
          h(LuiColorPicker, {
            dark: true,
            value: props.setting().color,
            options: COLOR_PRESETS.slice(),
            onChange: (color: string): void => props.onChange({ color }),
            onColorPickerMounted: (api: ColorPickerApi): void => {
              colorApi = api;
            },
          }),
        ),
      ),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-stroke-block' },
        h('div', { class: 'nova-live-player-dm-setting-font-title' }, t('livePlayer.dmSetting.stroke')),
        h('div', { class: 'nova-live-player-dm-setting-stroke-list' }, strokeButtonRadio()),
      ),
      h(
        'div',
        { class: 'nova-live-player-dm-setting-reset' },
        // 「同步屏蔽词」按钮：点击在按钮上方弹一次轻提示（按钮级 toast，非播放器全局 toast）。
        // 事件绑在按钮自身作为锚点，文案走 i18n，气泡 clamp 到弹幕面板、左右不贴边。
        h(
          'span',
          {
            class: 'nova-live-player-dm-setting-sync-block-tip-anchor',
            onClick: (event: MouseEvent): void => {
              event.stopPropagation();
              const anchor = event.currentTarget;
              if (!(anchor instanceof HTMLElement)) return;
              tipApi?.show(anchor, t('livePlayer.toast.sync_block_list'), {
                placement: 'top',
                kind: 'toast',
                boundary: tipBoundary(anchor),
                duration: 2000,
              });
            },
          },
          h(LuiButton, {
            type: 'transparent',
            dark: true,
            text: t('livePlayer.dmSetting.applyBlockWords'),
          }),
        ),
        h(LuiButton, {
          type: 'transparent',
          dark: true,
          text: t('livePlayer.common.reset'),
          onClick: (): void => {
            props.onReset();
          },
        }),
      ),
    );

    return h(
      'div',
      {
        class: 'nova-live-player-dm-setting-panel',
        'data-panel': 'danmaku',
        onMouseenter: (): void => props.onPointerEnter(),
        onMouseleave: (): void => props.onPointerLeave(),
        ...reactive({ hidden: (): boolean => !props.visible() }),
      },
      h(
        'div',
        { class: 'nova-live-player-dm-setting-box' },
        h(LuiPanel, {
          dark: true,
          pages: [
            { width: 320, height: 300 },
            { width: 300, height: 286 },
          ],
          onChange: (index: number): void => props.setPage(index),
          onPanelMounted: (api: PanelApi): void => {
            panelApi = api;
          },
        }, page1, page2),
      ),
      // 面板内浮层提示：独立声明式组件，随面板挂载 / 销毁；气泡 fixed 定位，
      // 只借用控制栏 tip 的 transition 动画，不挂 body、不影响面板布局。
      h(LuiTip, {
        dark: true,
        onTipMounted: (api: TipApi): void => {
          tipApi = api;
        },
      }),
    );
  },
);

/** 供根元素读取的只读类型别名。*/
export type DmSettingSignals = ReadonlySignal<NovaDanmakuSetting>;
