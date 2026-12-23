/**
 * ============================================
 * 视频色彩调整插件
 * ============================================
 * 面板与滤镜逻辑都由插件自己持有：
 * - 右键菜单项与面板通过播放器 UI 注册表注册
 * - 滤镜参数直接写入播放器 video 元素的 style.filter
 */

import type { Plugin, VideoPlayer, PluginMenuDefinition } from 'nova-video-player';
import { h, mount, destroy } from 'nova-video-player';
import type { VNode } from '@themelios/framework/types';
import { ColorPanel } from './ColorPanel';
import type { ColorPanelApi } from './ColorPanel';
import { injectPluginStyle } from '../utils/injectStyle';
import colorPanelCss from './colorpanel.scss?inline';

const DEFAULT_VALUE = 100;

class ColorPluginClass implements Plugin {
  readonly name = 'color';
  readonly version = '1.0.0';
  readonly description = 'Video color adjustment plugin';

  /** 色彩设置入口：声明式菜单项，安装 / 卸载由播放器注册表统一管理 */
  readonly menuItems: readonly PluginMenuDefinition[] = [
    {
      id: 'color.settings',
      position: 20,
      label: '视频色彩调整',
      onSelect: ({ player }): void => {
        player.openPanel?.('color');
      },
    },
  ];

  private player: VideoPlayer | null = null;
  private saturate = DEFAULT_VALUE;
  private brightness = DEFAULT_VALUE;
  private contrast = DEFAULT_VALUE;
  private panelApi: Partial<ColorPanelApi> = {};

  install(player: VideoPlayer): void {
    this.player = player;
    injectPluginStyle('color', colorPanelCss);

    let panelVNode: VNode | null = null;
    player.registerPanel?.({
      id: 'color',
      plugin: this.name,
      mount: ({ container }): (() => void) => {
        this.panelApi = {};
        panelVNode = h(ColorPanel, {
          onClose: (): void => {
            this.panelApi.close?.();
          },
          onSaturateChange: (value: number): void => {
            this.saturate = value;
            this.applyFilter();
          },
          onBrightnessChange: (value: number): void => {
            this.brightness = value;
            this.applyFilter();
          },
          onContrastChange: (value: number): void => {
            this.contrast = value;
            this.applyFilter();
          },
          onReset: (): void => {
            this.saturate = DEFAULT_VALUE;
            this.brightness = DEFAULT_VALUE;
            this.contrast = DEFAULT_VALUE;
            this.applyFilter();
          },
          onColorPanelMounted: (api: ColorPanelApi): void => {
            this.panelApi = api;
          },
        });
        mount(panelVNode, container);
        return (): void => {
          if (panelVNode) {
            destroy(panelVNode);
            panelVNode = null;
          }
          this.panelApi = {};
        };
      },
      open: (): void => {
        this.panelApi.open?.();
      },
      close: (): void => {
        this.panelApi.close?.();
      },
    });
  }

  /** 把当前参数写入 video 的 CSS filter，默认值不参与拼接 */
  private applyFilter(): void {
    const video = this.player?.getVideoElement?.() ?? null;
    if (!video) return;
    const parts: string[] = [];
    if (this.saturate !== DEFAULT_VALUE) parts.push(`saturate(${this.saturate}%)`);
    if (this.brightness !== DEFAULT_VALUE) parts.push(`brightness(${this.brightness}%)`);
    if (this.contrast !== DEFAULT_VALUE) parts.push(`contrast(${this.contrast}%)`);
    video.style.filter = parts.join(" ");
  }

  uninstall(): void {
    // 卸载时恢复默认滤镜，避免色彩残留
    this.saturate = DEFAULT_VALUE;
    this.brightness = DEFAULT_VALUE;
    this.contrast = DEFAULT_VALUE;
    this.applyFilter();
    this.player = null;
    this.panelApi = {};
  }
}

export function ColorPlugin(): Plugin {
  return new ColorPluginClass();
}
