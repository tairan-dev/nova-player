/**
 * ============================================
 * Hi-Res 无损音质控制栏按钮
 * ============================================
 * 原核心 RightControls 内置按钮迁入音效插件：
 * - 通过 `replace: "flac"` 整钮接管控制栏位置；
 * - 能力探测、可用轨与激活态全部读取播放器运行时状态；
 * - 点击直接调用 PlayerPort.setHiResAudio，与旧链路行为一致。
 */

import { h, defineComponent, useContext, useReactiveState, Show, t } from '@themelios/framework/core';
import { PlayerContext, PlayerStateKeyEnum, BrowserCapabilityDetector } from 'nova-video-player';
import type { PlayerStateMap } from 'nova-video-player';
import type { TypedStateManager } from '@themelios/framework/core/state';
import { HiRes } from './icons';

/** 浏览器是否支持无损解码（模块级只探测一次，与核心旧实现一致） */
const hiResSupported = BrowserCapabilityDetector.checkHiResAudioSupport().supported;

export type HiResButtonProps = Record<string, never>;

export const HiResButton = defineComponent<HiResButtonProps>((_props) => {
  const player = useContext(PlayerContext);
  const state = player?.state as TypedStateManager<PlayerStateMap> | undefined;

  const available = state
    ? useReactiveState(state, PlayerStateKeyEnum.HIRES_AUDIO_AVAILABLE)
    : undefined;
  const active = state
    ? useReactiveState(state, PlayerStateKeyEnum.HIRES_AUDIO_ACTIVE)
    : undefined;

  const isActive = (): boolean => Boolean(active?.value);
  const isVisible = (): boolean => hiResSupported && Boolean(available?.value);

  const onClick = (): void => {
    const next = !isActive();
    if (!player?.setHiResAudio?.(next)) return;
    state?.set(PlayerStateKeyEnum.HIRES_AUDIO_ACTIVE, next);
  };

  return h(
    Show,
    { when: (): boolean => isVisible() },
    h(
      'div',
      {
        class: [
          'nova-player-ctrl-btn nova-player-ctrl-flac',
          { 'state-active': isActive() },
        ],
        role: 'button',
        'aria-label': t(
          isActive()
            ? 'player.ui.tooltip.hires.disable'
            : 'player.ui.tooltip.hires.enable',
        ),
        onClick,
      },
      h('div', { class: 'nova-player-ctrl-btn-icon' }, h(HiRes)),
    ),
  );
});

export default HiResButton;
