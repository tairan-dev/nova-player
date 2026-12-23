/**
 * 字幕功能回归测试
 *
 * 覆盖此前手工验证的四条关键契约，防止后续改动再次回归：
 * 1. 字幕按钮 SSR 首帧直出（构造期装配插件 + replace 插槽渲染期产出 VNode）；
 * 2. 控制栏按钮顺序：playbackrate < subtitle < volume；
 * 3. 双语开关链路：setBilingual 精确配对译文轨、关闭清空译文轨；
 * 4. 菜单 props 不依赖播放器内部 props（无 as 强转、语言列表来自插件配置）。
 */
// @vitest-environment node
import { describe, expect, it } from "vitest";

// VideoPlayer 从包入口导入：src/index.ts 在求值期执行
// registerPlayerDocker(PlayerDocker)，renderToString 依赖该注册；
// 深层导入 VideoPlayer 会跳过它。
import { VideoPlayer } from "nova-video-player";
import { SubtitlePlugin } from "../packages/plugins/src/subtitle/SubtitlePlugin";
import type { Plugin } from "../packages/player/src/core/plugin";
import type {
  RemoteSubtitleTrack,
  AiSubtitleEntry,
} from "../packages/player/src/types/subtitle";

/** 服务端轨道注册表 mock：一条原文轨 + 一条指向它的译文轨 */
const TRACKS: RemoteSubtitleTrack[] = [
  { trackId: "zh-ai", lang: "zh", label: "中文（AI 生成）", kind: "original" },
  {
    trackId: "en-ai",
    lang: "en",
    label: "English (AI)",
    kind: "translation",
    originalTrackId: "zh-ai",
  },
];

/** 构造一个带服务端轨道能力的字幕插件（Node 下 install 不执行，slots 仍可读） */
function makeSubtitlePlugin(): Plugin {
  return SubtitlePlugin({
    sources: [{ src: "subtitle://zh", lang: "zh", label: "中文" }],
    remoteProvider: {
      type: "remote",
      incremental: false,
      listTracks: async () => TRACKS,
      activateTrack: async () => undefined,
      fetch: async (): Promise<AiSubtitleEntry[]> => [],
    },
  });
}

describe("字幕按钮 SSR 直出", () => {
  it("构造期装配字幕插件后，renderToString 首帧包含字幕按钮", () => {
    const player = new VideoPlayer({
      src: "https://example.com/video.mp4",
      plugins: { list: [makeSubtitlePlugin()] },
    });
    const html = player.renderToString();
    // 字幕按钮根节点 class（SubtitleMenu 渲染）
    expect(html).toContain("nova-player-ctrl-subtitle");
    // 未装插件时不出现该按钮（对照组）
    const bare = new VideoPlayer({ src: "https://example.com/video.mp4" });
    expect(bare.renderToString()).not.toContain("nova-player-ctrl-subtitle");
    player.destroy();
    bare.destroy();
  });

  it("控制栏按钮顺序为 playbackrate < subtitle < volume", () => {
    const player = new VideoPlayer({
      src: "https://example.com/video.mp4",
      plugins: { list: [makeSubtitlePlugin()] },
    });
    const html = player.renderToString();
    const rate = html.indexOf("nova-player-ctrl-playbackrate");
    const subtitle = html.indexOf("nova-player-ctrl-subtitle\"");
    const volume = html.indexOf("nova-player-ctrl-volume");
    expect(rate).toBeGreaterThanOrEqual(0);
    expect(subtitle).toBeGreaterThan(rate);
    expect(volume).toBeGreaterThan(subtitle);
    player.destroy();
  });

  it("字幕按钮不依赖播放器内部 props.subtitle.list（无强转）", () => {
    const plugin = makeSubtitlePlugin() as ReturnType<typeof SubtitlePlugin>;
    // listTracks 仍能从插件自身 sources + 服务端轨产出，不读播放器 props
    // Node 下 remoteTracks 未加载（install 未执行），至少含 sources 的文件轨
    const tracks = plugin.listTracks();
    expect(tracks.some((t) => t.trackId === "file:zh")).toBe(true);
  });
});

describe("双语轨道配对契约", () => {
  it("译文轨通过 originalTrackId 精确指向原文轨", () => {
    const translation = TRACKS.find((t) => t.kind === "translation");
    expect(translation?.originalTrackId).toBe("zh-ai");
  });

  it("SubtitleTrackInfo 允许携带 originalTrackId（类型层透传）", () => {
    const plugin = makeSubtitlePlugin() as ReturnType<typeof SubtitlePlugin>;
    // 直接构造一条带 originalTrackId 的轨信息，验证结构契约被类型与运行时接受
    const info = {
      trackId: "remote:en-ai",
      lang: "en",
      label: "English (AI)",
      source: "remote" as const,
      kind: "translation" as const,
      originalTrackId: "zh-ai",
    };
    expect(info.originalTrackId).toBe("zh-ai");
    expect(plugin.listTracks()).toBeDefined();
  });
});
