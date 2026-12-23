import { describe, expect, it, vi } from 'vitest';

// 切断 nova-video-player 的真实依赖链：locales.ts 仅用它的内置语言包做合并基线，
// 测试只关心 live-player 自身词条。真实模块会连带加载 lottie-web（CJS），
// 在 vitest 的 ESM 环境里产生与本测试无关的加载错误。
vi.mock('nova-video-player', () => ({
  bundledZhCN: {},
  bundledEnUS: {},
}));

import {
  LIVE_PLAYER_MESSAGES,
  getLivePlayerMessages,
} from '../packages/live-player/src/i18n/locales';

/**
 * live-player 面板内浮层提示（tip / toast）文案回归测试。
 *
 * 覆盖本轮为直播播放器新增的四类提示：
 * - 智能防挡 checkbox 说明（等价点播「防挡字幕」）
 * - 高级设置箭头说明（等价点播「高级」图标，唯一朝下）
 * - 同步屏蔽词按钮 toast
 * - 音量均衡三档说明 + 三档选项名
 *
 * 这些文案统一走 t() 读取；任一语言缺 key，运行时会回退成 key 字面量，
 * 这里在测试阶段提前拦截。
 */
const REQUIRED_KEYS = [
  'livePlayer.tooltip.smartMask',
  'livePlayer.tooltip.special_more',
  'livePlayer.toast.sync_block_list',
  'livePlayer.tooltip.loudness.standard',
  'livePlayer.tooltip.loudness.dynamic',
  'livePlayer.tooltip.loudness.off',
  'livePlayer.settings.loudness.standard',
  'livePlayer.settings.loudness.dynamic',
  'livePlayer.settings.loudness.off',
  'livePlayer.settings.loudness.title',
] as const;

const LOCALES: Array<[string, Record<string, string>]> = [
  ['zh-CN', LIVE_PLAYER_MESSAGES['zh-CN']],
  ['en-US', LIVE_PLAYER_MESSAGES['en-US']],
];

describe('live-player 面板浮层提示 i18n', () => {
  for (const [locale, messages] of LOCALES) {
    it(`${locale} 包含全部 tip/toast 文案 key`, () => {
      const missing = REQUIRED_KEYS.filter((key) => !messages[key]);
      expect(missing).toEqual([]);
    });

    it(`${locale} tip/toast 文案非空`, () => {
      for (const key of REQUIRED_KEYS) {
        expect(messages[key]?.trim().length ?? 0).toBeGreaterThan(0);
      }
    });
  }

  it('getLivePlayerMessages 返回副本且含新增文案', () => {
    const copy = getLivePlayerMessages('zh-CN');
    expect(copy['livePlayer.toast.sync_block_list']).toBe('弹幕屏蔽列表已同步');
    // 修改副本不影响内置词条
    copy['livePlayer.toast.sync_block_list'] = 'changed';
    expect(LIVE_PLAYER_MESSAGES['zh-CN']['livePlayer.toast.sync_block_list']).toBe(
      '弹幕屏蔽列表已同步',
    );
  });

  it('音量均衡三档说明可区分', () => {
    for (const [, messages] of LOCALES) {
      expect(messages['livePlayer.tooltip.loudness.standard']).not.toBe(
        messages['livePlayer.tooltip.loudness.dynamic'],
      );
      expect(messages['livePlayer.tooltip.loudness.dynamic']).not.toBe(
        messages['livePlayer.tooltip.loudness.off'],
      );
    }
  });
});
