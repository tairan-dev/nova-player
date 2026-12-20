# 原生播放桥（NativeMediaBridge / CicadaPlayer）

本文说明「播放器 API → Electron 主进程 → CicadaPlayer.exe」这条原生链路的契约，
以及 `demo-native`（原 `apps/nova-native`，已并入本仓库）里怎么验证它。

## 1. 分层

```
渲染进程（Nova UI / 插件 / 弹幕）
  │  只依赖 NativeMediaBridge（MediaClock + 控制 + 清晰度 + 画面能力）
  ▼
preload（@themelios/nova-native/preload）   window.themeliosNative = { send, onEvent }
  │  ipcRenderer（通道 themelios:native-player:command / :event）
  ▼
主进程（@themelios/nova-native/main）       NativePlayerHost / registerNativePlayerIpc
  │  stdin/stdout JSON 行协议（{cmd:...} / {event:...}）
  ▼
CicadaPlayer.exe（platform/node，D3D11 子窗口经 SetParent 打到宿主窗口树）
```

- 渲染层不感知 IPC：`getNativePlayerTransport()` 拿不到传输对象时自动回落 HTML5/Web 后端。
- 时间轴统一走 `MediaClock`（原生事件锚点 + RAF 外推），弹幕 / 字幕 / 控制栏复用同一时钟。
- 画面区域由播放器用 `setVideoRect()` 上报（CSS 逻辑像素，主进程按 scaleFactor 换算物理像素）。

## 2. IPC 命令（renderer → 主进程 → exe）

命令在 `packages/native/src/protocol.ts` 里白名单校验，渲染层不能注入任意载荷。

| 协议命令 | 参数 | 对应 exe 命令 | 说明 |
| --- | --- | --- | --- |
| `attach` / `rect` / `resize` | `rect` | `setSurface*` | 原生子窗口挂载与区域贴合 |
| `detach` | - | `detachSurface` | 释放画面 |
| `load` | `url`、`startTime`、`autoplay` | `load` | 直链（mp4 / flv / m3u8 / mpd） |
| `loadManifest` | `manifest`（JSON 文本） | `loadManifest` | 对象模式清单（DASH / HLS 均可） |
| `play` / `pause` / `seek` | `time`（秒） | `play` / `pause` / `seek` | 主进程内部换算毫秒 |
| `volume` / `muted` / `rate` / `loop` | | `volume` / `mute` / `speed` / `loop` | |
| `quality` | `index`（`-1` = 自动 ABR） | `selectTrack` | 视频档位切换 / 自动选档 |
| `scaleMode` | `value` 0/1/2（FIT/CROP/EXTRACTTOFIT） | `scaleMode` | 画面缩放模式 |
| `mirrorMode` | `value` 0/1/2（无/水平/垂直） | `mirrorMode` | 画面镜像 |
| `rotateMode` | `value` 0/90/180/270 | `rotateMode` | 画面旋转 |
| `decoder` | `value` 0/1（硬解/软解） | `decoder` | 解码器偏好 |
| `option` | `key`、`value` | `setOption` | 透传 CicadaSetOption |
| `captureScreen` | - | `captureScreen` | 截屏，结果经 `captureScreen` 事件回推 |

## 3. 主进程事件（exe → 主进程 → renderer）

`NativePlayerHostMessage`（时间单位一律秒）：`prepared`、`position`、`buffered`、
`play`、`playing`、`pause`、`ended`、`seeking`、`seeked`、`waiting`、`canplay`、
`videoSize`、`mediaInfo`、`currentStream`、`streamSwitch`、`stats`、`downloadSpeed`、
`captureScreen`、`error`。

## 4. NativeMediaBridge 方法 ↔ 播放器 API

| Bridge 方法 | 播放器入口 | 说明 |
| --- | --- | --- |
| `play/pause/seek/setVolume/setMuted/setPlaybackRate/setLoop` | `play/pause/seek/setVolume/...` | 同名 API 直接下发 |
| `load({url,startTime,autoplay})` | `load()` / 切源 | `{` 开头的源走 `loadManifest` |
| `getVideoSize/getCurrentTime/getDuration/isPaused` | 状态快照 | 由事件锚点维护，同步读 |
| `getQualities/getQualityMode/getCurrentQuality/setQuality` | `getQualities/getQualityMode/getCurrentQuality/setQuality` | `setQuality('auto')` → `quality index -1` |
| `getPlaybackStats` | `getPlaybackStats()` | 统计面板 / 图表 |
| `setMirror` | `setMirror()` | `mirrorMode` |
| `setRotation` | -（原生专属，demo API 面板） | `rotateMode` |
| `setScaleMode` | -（原生专属，demo API 面板） | `scaleMode` |
| `setDecoder` | -（宿主配置，demo API 面板） | `decoder` |
| `setOption` | -（高级透传） | `setOption` |
| `captureScreen` | -（原生专属，demo API 面板） | 返回 base64 PNG，3s 超时 |
| `setVideoRect/destroy` | 挂载与销毁 | |

> 画面比例 `setAspectRatio` 不需要单独的原生命令：播放器把 `video-wrap` 收缩到目标
> 比例后再上报矩形，原生子窗口按矩形贴合即得到同样的 letterbox 效果。

## 5. 自动切换清晰度（ABR）

1. 媒体解析完成 → exe 上报 `mediaInfo`（全部视频档位）→ bridge 规整成 `getQualities()`；
2. 播放器 `getQualityMode()` 为 `adaptive` 时，清晰度菜单出现「自动」项；
3. `setQuality('auto')` → `quality index=-1` → exe 用实测下载速度选档，并每 2s 复查
   （`autoQualityTick`），可在不锁死低档的情况下升档；
4. 手动选档 → `quality index=<streamIndex>`，切换结果经 `streamSwitch` 事件回推，
   播放器据此结束「切换中」状态并广播 `QUALITY_CHANGE_RENDERED`。

## 6. demo-native

```powershell
cd packages/nova-player
pnpm install          # 首次：注册 demo-native 工作区
pnpm demo:native      # electron-vite dev
pnpm build:demo-native
```

- 环境变量：`NOVA_PLAYER_EXE` 指定 `NovaPlayer.exe`；`NOVA_NATIVE_WEB=1` 强制纯 Web 后端。
- 文件选择：本地视频与 JSON 清单都由主进程 `dialog.showOpenDialog` 打开（挂在同一应用窗口），
  并按类型记忆上次目录（`userData/file-dialog.json`）；JSON 文件内容由主进程读取后回传。
- 右侧「API」Tab：状态快照、播放控制、倍速/音量/循环、清晰度（含自动）、
  镜像 / 旋转 / 缩放模式 / 画面比例 / 截屏、解码器、弹幕发送与显示参数——
  即播放器 API 与原生桥能力的逐项手动验证入口。
