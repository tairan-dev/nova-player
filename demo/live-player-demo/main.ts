/**
 * 直播播放器 demo。
 *
 * 页面 HTML 里不写任何自定义元素标签：播放器元素由本文件用 JS 创建并 append，
 * 所有操作结果与 `nova-live-player:*` 事件都写入页面最下方的事件日志。
 */

import { LIVE_PLAYER_EVENTS } from "@themelios/live-player";
import { registerLivePlayerElements } from "@themelios/live-player";
import { LivePlayerElement } from "@themelios/live-player";
import type { NovaQualityCandidate } from "@themelios/live-player";
import { createDanmakuPlugin } from "@themelios/plugins/danmaku";
import { createFlvPlugin } from "@themelios/plugins/flv";
import { createHlsPlugin } from "@themelios/plugins/hls";

const DEMO_STREAM = "http://127.0.0.1:9000/video/dash2/master-segmentbase.m3u8";

/** demo 清晰度候选（真实插件就绪后会被插件档位替换）。 */
const DEMO_QUALITIES: NovaQualityCandidate[] = [
  { qn: "10000", label: "原画" },
  { qn: "400", label: "高清" },
  { qn: "250", label: "流畅" },
];

/**
 * 左上角水印（`top.start` 插槽内容）。
 *
 * 结构与内联样式 1:1 对齐原版 `.web-player-icon-roomStatus`：
 * 定位 / 层级 / pointer-events 由内容自带（消费方约定），播放器只提供挂载锚点。
 */
const WATERMARK_HTML = `<div class="web-player-icon-roomStatus" style="position: absolute; left: 10px; top: 10px; z-index: 3; pointer-events: none; background: none; font-size: 0px; text-align: left;">
  <svg width="80" height="20" opacity="0.4" viewBox="0 0 80 20" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
    <rect width="80" height="20" fill="url(#pattern0_16820_50528)"></rect>
    <defs>
    <pattern id="pattern0_16820_50528" patternContentUnits="objectBoundingBox" width="1" height="1">
    <use xlink:href="#image0_16820_50528" transform="matrix(0.00208333 0 0 0.00833333 -0.00416667 0)"></use>
    </pattern>
    <image id="image0_16820_50528" width="484" height="120" preserveAspectRatio="none" xlink:href="data:image/png;base64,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"></image>
    </defs>
  </svg>

  <div style="
    opacity: 0.4;
    font-size: 14px;
    background: none;
    color: #fff;
    margin-top: 5px;
    white-space: nowrap;
  ">1218132566</div>
</div>`;

registerLivePlayerElements();

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const logList = $<HTMLUListElement>("log-list");

/** 写入一条事件日志。 */
const log = (message: string): void => {
  const item = document.createElement("li");
  item.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
  logList.appendChild(item);
  const first = logList.firstElementChild;
  if (logList.childElementCount > 300 && first) logList.removeChild(first);
  logList.scrollTop = logList.scrollHeight;
};

/** 创建播放器元素（不写 HTML 标签）。 */
const player = document.createElement("nova-live-player") as LivePlayerElement;
player.options = {
  autoplay: true,
  muted: true,
  locale: "zh-CN",
  room: "演示房间 · 10001",
  line: "main",
  lineCandidates: [
    { line: "main", label: "主线" },
    { line: "backup1", label: "备线1" },
    { line: "backup2", label: "备线2" },
  ],
  persist: true,
  // 左上角水印经 `top.start` 锚点插槽传入（内容由插件/开发者提供）。
  slots: [{ id: "watermark", slot: "top.start", content: WATERMARK_HTML }],
  // 流媒体与弹幕全部由开发者传入插件：live-player 不自建加载器 / 弹幕引擎。
  plugins: [
    createHlsPlugin({ autoplay: false, useLocalHls: false }),
    createFlvPlugin({ autoplay: false, isLive: true }),
    createDanmakuPlugin(),
  ],
};
$("demo-player").appendChild(player);

/** 订阅全部播放器事件。 */
for (const type of Object.values(LIVE_PLAYER_EVENTS)) {
  player.addEventListener(type, (event: Event): void => {
    const detail = (event as CustomEvent<unknown>).detail;
    const text = detail === undefined ? "" : ` ${JSON.stringify(detail)}`;
    log(`事件 ${type.replace("nova-live-player:", "")}${text}`);
  });
}

/** 流地址输入。 */
const urlInput = $<HTMLInputElement>("stream-url");
urlInput.value = DEMO_STREAM;

/** 加载默认流。 */
player.setStream(DEMO_STREAM);
log(`播放器已创建，恢复音量 ${player.volume}，持久化 ${player.persist}`);
log("ready 后可在播放器内右键弹幕测试菜单");

/** 持续投递模拟弹幕，便于测试右键菜单。 */
const SAMPLE_DANMAKU = [
  { text: "这个直播间画质好清晰", uid: "1001", uname: "观众甲" },
  { text: "主播今天状态不错", uid: "1002", uname: "观众乙" },
  { text: "前排围观", uid: "1003", uname: "观众丙" },
  { text: "666666", uid: "1001", uname: "观众甲" },
  { text: "弹幕速度可以调慢一点", uid: "1004", uname: "观众丁" },
];
let danmakuIndex = 0;
setInterval((): void => {
  const sample = SAMPLE_DANMAKU[danmakuIndex % SAMPLE_DANMAKU.length];
  danmakuIndex += 1;
  player.sendDanmaku(sample.text, {
    uid: sample.uid,
    uname: sample.uname,
    color: danmakuIndex % 3 === 0 ? "#ffd5a2" : "#ffffff",
  });
}, 2200);

/** 操作按钮。 */
$("btn-load").addEventListener("click", (): void => {
  const url = urlInput.value.trim();
  if (!url) return;
  player.setStream(url);
  void player.play();
  log(`调用 setStream(${url})`);
});

$("btn-play").addEventListener("click", (): void => {
  void player.play();
  log("调用 play()");
});

$("btn-pause").addEventListener("click", (): void => {
  player.pause();
  log("调用 pause()");
});

$("btn-mute").addEventListener("click", (): void => {
  player.toggleMute();
  log(`调用 toggleMute() -> muted=${player.muted}`);
});

$("btn-volume").addEventListener("click", (): void => {
  const next = player.volume > 50 ? 40 : 80;
  player.setVolume(next);
  log(`调用 setVolume(${next})`);
});

$("btn-web-full").addEventListener("click", (): void => {
  player.toggleWebFullscreen();
  log(`调用 toggleWebFullscreen() -> ${player.screenModeValue}`);
});

$("btn-mini").addEventListener("click", (): void => {
  const mini = player.toggleMini();
  log(`调用 toggleMini() -> mini=${player.mini} (${mini ? "已切换" : "未切换"})`);
});

$("btn-full").addEventListener("click", (): void => {
  void player.toggleFullscreen();
  log("调用 toggleFullscreen()");
});

let qualityIndex = 0;
$("btn-quality").addEventListener("click", (): void => {
  const current = player.getQualityCandidates();
  const list = current.length > 0 ? current : DEMO_QUALITIES;
  if (current.length === 0)
    player.setQualityCandidates(DEMO_QUALITIES, DEMO_QUALITIES[0].qn);
  const candidate = list[qualityIndex % list.length];
  qualityIndex += 1;
  void player.setQuality(candidate.qn).then((ok) => {
    log(`调用 setQuality(${candidate.qn}) -> ${ok ? "成功" : "失败"}`);
  });
});

$("btn-menu").addEventListener("click", (): void => {
  player.openContextMenu();
  log("调用 openContextMenu()");
});

$("btn-info").addEventListener("click", (): void => {
  player.openPanel("info");
  log("调用 openPanel(info)");
});

$("btn-hotkey").addEventListener("click", (): void => {
  player.openPanel("hotkey");
  log("调用 openPanel(hotkey)");
});

$("btn-dm-setting").addEventListener("click", (): void => {
  player.openPanel("danmaku");
  log("调用 openPanel(danmaku)");
});

$("btn-clear-log").addEventListener("click", (): void => {
  logList.replaceChildren();
});

/** 切换悬浮小窗配色（深色 / 浅色）：验证 data-mini-theme 双主题与持久化。 */
$("btn-mini-theme").addEventListener("click", (): void => {
  const next = player.miniTheme === "light" ? "dark" : "light";
  player.setMiniTheme(next);
  log(`切换小窗配色 -> ${next}（滚动出视口触发小窗后观察外壳颜色）`);
});

/** 动态切换语言：验证显式响应式文案是否跟随 localeSignal 更新。 */
let useEnglish = false;
$("btn-locale").addEventListener("click", (): void => {
  useEnglish = !useEnglish;
  const locale = useEnglish ? "en-US" : "zh-CN";
  player.setLocale(locale);
  const labeled = player.querySelector<HTMLElement>(".nova-live-player-control button[data-action='toggle-play']");
  log(`调用 setLocale(${locale}) -> ${player.getLocale()}，播放按钮 aria-label "${labeled?.getAttribute("aria-label") ?? ""}"`);
});

/** 动态换插件：验证插件 diff 生效且 <video> 不被重建。 */
let danmakuPluginInstalled = true;
$("btn-swap-plugin").addEventListener("click", (): void => {
  const videoBefore = player.getVideoElement();
  danmakuPluginInstalled = !danmakuPluginInstalled;
  const current = player.options;
  const plugins = current.plugins ?? [];
  const others = plugins.filter((plugin) => !("name" in plugin) || plugin.name !== "danmaku");
  player.options = {
    ...current,
    plugins: danmakuPluginInstalled ? [...others, createDanmakuPlugin()] : others,
  };
  const sameVideo = player.getVideoElement() === videoBefore;
  const layer = player.querySelector("nova-live-player-danmaku");
  log(
    `动态换插件 -> 弹幕插件${danmakuPluginInstalled ? "重新创建" : "移除"}，` +
      `video ${sameVideo ? "未重建" : "被重建"}，弹幕层${layer ? "存在" : "不存在"}` +
      `（内部引用${player.getDanmakuElement() ? "有" : "无"}）`,
  );
});

urlInput.addEventListener("keydown", (event: KeyboardEvent): void => {
  if (event.key === "Enter") {
    (document.getElementById("btn-load") as HTMLButtonElement).click();
  }
});
