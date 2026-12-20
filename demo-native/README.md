# nova-native · Nova 播放器原生后端 Demo

Electron + `@themelios/nova-native`：把 Nova 播放器（同一套 UI / 插件 / 弹幕 / 字幕）
接到 **CicadaPlayer.exe** 原生播放内核上，视频画面由原生进程直接绘制到宿主窗口的
子窗口（跨进程 `SetParent` 打孔），网页只负责控制栏 / 弹幕 / 字幕等浮层。

> 说明：本目录原先位于仓库根 `apps/nova-native`，现已迁入 nova-player 仓库内，
> 与 `demo`（Web 点播）、`demo-prod`、`demo/live-player-demo`（直播）并列。

## 运行

```powershell
cd packages/nova-player
pnpm install          # 首次：把 demo-native 注册进工作区
pnpm demo:native      # 开发模式（electron-vite dev）
pnpm build:demo-native
```

纯前端（不开原生后端）调试：

```powershell
pnpm --filter nova-native run dev   # 然后在地址后加 ?web=1，或设置 NOVA_NATIVE_WEB=1
```

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `NOVA_PLAYER_EXE` | 指定 `NovaPlayer.exe` 路径（默认开发路径 / 打包后 resources） |
| `NOVA_NATIVE_WEB=1` | 强制走纯 Web（HTML5）后端，用于对比 |
| `NOVA_NATIVE_TEST` / `_INTERACT` / `_PROBE` / `_PLAYLIST` / `_STRESS` / `_SEEK` | 自动化探针（见 `src/main/index.ts`） |

## 功能

- **添加媒体**：URL 直链（mp4 / flv / hls 的 `.m3u8` / dash 的 `.mpd`）或
  MediaManifest JSON 清单（对象模式，走 `loadManifest`，DASH / HLS 均可）。
- **文件选择**：视频与 JSON 都由主进程 `dialog.showOpenDialog` 打开并挂在本窗口上，
  按类型记住上次浏览目录（`userData/file-dialog.json`），再次选择直接回到上次位置。
- **清晰度**：原生 `mediaInfo` 上报全部档位，清晰度菜单含「自动」（ABR，按实测码率选档），
  手动切档经 `streamSwitch` 事件回执。
- **右侧 API Tab**：播放器公开 API + 原生桥能力逐项验证
  （播放 / 跳转 / 倍速 / 音量 / 循环 / 清晰度含自动 / 镜像 / 旋转 / 缩放模式 /
  画面比例 / 截屏 / 解码器 / 弹幕发送与显示参数 / 统计快照）。
- **弹幕 / 字幕**：与 Web 端完全同一套插件，时间轴来自 `MediaClock`
  （原生事件锚点 + RAF 外推），不依赖 `<video>`。
- **窗口**：透明无边框窗口 + 系统标题栏覆盖层；全屏映射为窗口全屏
  （原生画面是窗口子窗口，浏览器元素全屏会让子窗口失配）。

链路与协议细节见 [`../docs/native-bridge.md`](../docs/native-bridge.md)。

## 目录

```
src/main/index.ts        Electron 主进程：窗口、原生 IPC、文件选择、探针
src/preload/index.ts     暴露 window.themeliosNative / window.novaShell
src/renderer/index.html  页面骨架（标题栏 / 播放区 / 侧栏 / 添加媒体弹窗）
src/renderer/src/renderer.ts   播放器装配（原生桥 + 插件 + 播放列表 + 添加媒体）
src/renderer/src/api-panel.ts  右侧 API 面板
src/renderer/src/styles.css    页面样式
```
