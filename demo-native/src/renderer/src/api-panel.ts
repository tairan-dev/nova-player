/**
 * ============================================
 * 原生 demo：播放器 / 原生桥 API 操作面板
 * ============================================
 * 参考 QtPlayer 的 ApiPanel（右侧常驻面板）做法，把播放器公开 API 与
 * 原生桥（CicadaPlayer）专属能力集中在一处，方便逐项手动验证：
 *
 * - 播放器 API：播放/暂停、跳转、倍速、音量、静音、循环、清晰度（含自动档）、
 *   画面比例、镜像、弹幕发送/显隐/透明度/速度、统计信息
 * - 原生桥 API：画面旋转、缩放模式（ScaleMode）、解码器（硬解/软解）、
 *   截屏（captureScreen → base64 PNG 预览 + 下载）
 *
 * 面板只做 UI 与调用，不复制播放器逻辑；原生能力缺失时对应控件禁用并标注。
 */

import type { VideoPlayer, NativeMediaBridge } from 'nova-video-player';

type QualityList = ReturnType<VideoPlayer['getQualities']>;

/** 控件容器：section 标题 + 若干行 */
function section(title: string, ...rows: HTMLElement[]): HTMLElement {
  const node = document.createElement('section');
  node.className = 'api-section';
  const head = document.createElement('h3');
  head.className = 'api-section-title';
  head.textContent = title;
  node.append(head, ...rows);
  return node;
}

/** 一行：label + 控件 */
function row(label: string, control: HTMLElement): HTMLElement {
  const node = document.createElement('div');
  node.className = 'api-row';
  const span = document.createElement('span');
  span.className = 'api-label';
  span.textContent = label;
  node.append(span, control);
  return node;
}

/** 按钮 */
function button(
  label: string,
  onClick: () => void,
  opts: { disabled?: boolean; primary?: boolean } = {},
): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `api-btn${opts.primary === true ? ' is-primary' : ''}`;
  el.textContent = label;
  el.disabled = opts.disabled === true;
  el.addEventListener('click', onClick);
  return el;
}

/** 按钮组（按钮 / 输入框 / 下拉都可放进来，统一 flex 排列） */
function buttonGroup(...children: HTMLElement[]): HTMLElement {
  const node = document.createElement('span');
  node.className = 'api-btn-group';
  node.append(...children);
  return node;
}

/** 只读键值文本 */
function readout(): HTMLElement {
  const el = document.createElement('span');
  el.className = 'api-readout';
  return el;
}

/** 下拉选择 */
function picker(
  entries: Array<{ value: string; label: string }>,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const el = document.createElement('select');
  el.className = 'api-select';
  for (const entry of entries) {
    const option = document.createElement('option');
    option.value = entry.value;
    option.textContent = entry.label;
    el.append(option);
  }
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

/** 数字输入 */
function numberInput(
  value: number,
  attrs: { min?: number; max?: number; step?: number },
  onChange: (value: number) => void,
): HTMLInputElement {
  const el = document.createElement('input');
  el.className = 'api-input';
  el.type = 'number';
  el.value = String(value);
  if (attrs.min !== undefined) el.min = String(attrs.min);
  if (attrs.max !== undefined) el.max = String(attrs.max);
  el.step = String(attrs.step ?? 0.05);
  el.addEventListener('change', () => {
    const next = Number(el.value);
    if (Number.isFinite(next)) onChange(next);
  });
  return el;
}

/**
 * 挂载 API 面板
 * @param player - 播放器实例
 * @param bridge - 原生桥（纯 Web 后端时为空，原生专属控件禁用）
 */
export function setupApiPanel(
  player: VideoPlayer,
  bridge: NativeMediaBridge | null,
): void {
  const host = document.getElementById('api-panel');
  if (!host) return;
  const native = bridge !== null;
  host.textContent = '';

  // ---------------- 状态 ----------------
  const stateReadout = readout();
  const statsReadout = readout();
  statsReadout.style.whiteSpace = 'pre-line';

  // ---------------- 播放 ----------------
  const playPause = button('播放 / 暂停', () => player.toggle(), {
    primary: true,
  });
  const back10 = button('-10s', () => player.seekBy(-10));
  const forward10 = button('+10s', () => player.seekBy(10));
  const reload = button('重载当前源', () => player.reload());
  const seekInput = numberInput(0, { min: 0, step: 1 }, (value) =>
    player.seek(value),
  );
  seekInput.classList.add('api-input-wide');
  const seekBtn = button('跳转到秒', () => player.seek(Number(seekInput.value)));

  // ---------------- 声音 ----------------
  const muteBtn = button('静音切换', () => player.toggleMute());
  const volumeInput = numberInput(player.getVolume(), { min: 0, max: 1, step: 0.05 }, (value) =>
    player.setVolume(value),
  );
  const ratePicker = picker(
    [0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => ({
      value: String(rate),
      label: `${rate}x`,
    })),
    (value) => player.setPlaybackRate(Number(value)),
  );
  ratePicker.value = String(player.getPlaybackRate());
  const loopPicker = picker(
    [
      { value: 'on', label: '循环开' },
      { value: 'off', label: '循环关' },
    ],
    (value) => player.setLoop(value === 'on'),
  );

  // ---------------- 清晰度 ----------------
  const qualityReadout = readout();
  const qualityPicker = picker([], (value) => {
    // 'auto' 由播放器转成原生「按实测码率自动选档」（quality index -1）
    player.setQuality(value);
  });
  const refreshQuality = (): void => {
    const list: QualityList = player.getQualities();
    const current = player.getCurrentQuality();
    qualityPicker.textContent = '';
    const autoEntry = document.createElement('option');
    autoEntry.value = 'auto';
    autoEntry.textContent = `自动（ABR）`;
    qualityPicker.append(autoEntry);
    for (const level of list) {
      const option = document.createElement('option');
      option.value = level.id;
      option.textContent = level.label ?? level.id;
      qualityPicker.append(option);
    }
    qualityPicker.value = current === 'auto' ? 'auto' : current;
    qualityReadout.textContent = `${current || '未知'} · 能力 ${player.getQualityMode()} · ${list.length} 档`;
  };
  refreshQuality();

  // ---------------- 画面（播放器 + 原生） ----------------
  const mirrorBtn = button('镜像切换', () => {
    const next = !(mirrorBtn.dataset.on === '1');
    mirrorBtn.dataset.on = next ? '1' : '0';
    mirrorBtn.classList.toggle('is-primary', next);
    player.setMirror(next);
  });
  const rotatePicker = picker(
    ['0', '90', '180', '270'].map((deg) => ({ value: deg, label: `${deg}°` })),
    (value) => bridge?.setRotation?.(Number(value)),
  );
  rotatePicker.disabled = !native;
  const scalePicker = picker(
    [
      { value: '0', label: 'FIT（完整显示）' },
      { value: '1', label: 'CROP（裁剪填满）' },
      { value: '2', label: 'EXTRACTTOFIT' },
    ],
    (value) => bridge?.setScaleMode?.(Number(value)),
  );
  scalePicker.disabled = !native;
  const aspectPicker = picker(
    [
      { value: '0:0', label: '自适应 0:0' },
      { value: '4:3', label: '4:3' },
      { value: '16:9', label: '16:9' },
    ],
    (value) => player.setAspectRatio(value),
  );
  const captureResult = document.createElement('div');
  captureResult.className = 'api-capture';
  const captureBtn = button(
    '截屏',
    () => {
      if (!bridge?.captureScreen) return;
      captureResult.textContent = '截屏中…';
      void bridge.captureScreen().then((data) => {
        if (!data) {
          captureResult.textContent = '截屏失败 / 超时';
          return;
        }
        captureResult.textContent = '';
        const image = document.createElement('img');
        image.className = 'api-capture-image';
        image.src = `data:image/png;base64,${data}`;
        const download = document.createElement('a');
        download.className = 'api-capture-download';
        download.href = `data:image/png;base64,${data}`;
        download.download = `nova-capture-${Date.now()}.png`;
        download.textContent = '下载 PNG';
        captureResult.append(image, download);
      });
    },
    { disabled: !native },
  );

  // ---------------- 解码（原生） ----------------
  const decoderPicker = picker(
    [
      { value: 'hardware', label: '硬解' },
      { value: 'software', label: '软解' },
    ],
    (value) => bridge?.setDecoder?.(value === 'software' ? 'software' : 'hardware'),
  );
  decoderPicker.disabled = !native;

  // ---------------- 弹幕 ----------------
  const danmakuInput = document.createElement('input');
  danmakuInput.className = 'api-input api-input-wide';
  danmakuInput.type = 'text';
  danmakuInput.placeholder = '发送一条弹幕…';
  danmakuInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') sendDanmaku();
  });
  const sendDanmaku = (): void => {
    const text = danmakuInput.value.trim();
    if (text.length === 0) return;
    player.sendDanmaku(text);
    danmakuInput.value = '';
  };
  const danmakuToggle = button('弹幕显隐', () => {
    const visible = player.toggleDanmaku();
    danmakuToggle.dataset.on = visible ? '1' : '0';
  });
  const opacityInput = numberInput(1, { min: 0, max: 1, step: 0.1 }, (value) =>
    player.setDanmakuOpacity(value),
  );
  const speedInput = numberInput(1, { min: 0.1, max: 5, step: 0.1 }, (value) =>
    player.setDanmakuSpeed(value),
  );

  // ---------------- 组装 ----------------
  host.append(
    section(
      '状态',
      row('播放器 / 后端', stateReadout),
      row('统计', statsReadout),
    ),
    section(
      '播放',
      row('播放控制', buttonGroup(playPause, back10, forward10, reload)),
      row('跳转', buttonGroup(seekInput, seekBtn)),
    ),
    section(
      '声音',
      row('静音', muteBtn),
      row('音量', volumeInput),
      row('倍速', ratePicker),
      row('循环', loopPicker),
    ),
    section(
      '清晰度',
      row('当前', qualityReadout),
      row('切换', buttonGroup(qualityPicker, button('刷新档位', refreshQuality))),
    ),
    section(
      '画面',
      row('镜像', mirrorBtn),
      row('旋转', rotatePicker),
      row('缩放模式', scalePicker),
      row('画面比例', aspectPicker),
      row('原生截屏', buttonGroup(captureBtn)),
      captureResult,
    ),
    section('解码（原生）', row('解码器', decoderPicker)),
    section(
      '弹幕',
      row('发送', buttonGroup(danmakuInput, button('发送', sendDanmaku))),
      row('显隐', danmakuToggle),
      row('透明度', opacityInput),
      row('速度', speedInput),
    ),
  );

  if (!native) {
    const hint = document.createElement('p');
    hint.className = 'api-hint';
    hint.textContent = '当前为纯 Web 后端：旋转 / 缩放模式 / 解码器 / 截屏等原生能力不可用。';
    host.prepend(hint);
  }

  // ---------------- 状态刷新（500ms） ----------------
  const refreshState = (): void => {
    const stats = player.getPlaybackStats();
    stateReadout.textContent = `${player.getPlayerTypeName()} · ${stats.mediaType} · ${player.isNativeMedia() ? 'native' : 'web'}`;
    statsReadout.textContent = [
      `时间 ${player.getCurrentTime().toFixed(1)} / ${player.getDuration().toFixed(1)}s`,
      `音量 ${Math.round(player.getVolume() * 100)}% · 静音 ${player.isMuted() ? '是' : '否'} · ${player.getPlaybackRate()}x`,
      `分辨率 ${stats.width}×${stats.height} · 编码 ${stats.videoCodec || '-'}`,
      `帧率 ${stats.fps.toFixed(0)} · 下载 ${(stats.downloadSpeed / 1024 / 1024).toFixed(2)} MB/s · 缓冲 ${stats.bufferAhead.toFixed(1)}s`,
      `清晰度 ${player.getCurrentQuality() || '-'}（${player.getQualityMode()}）`,
    ].join('\n');
    refreshQuality();
  };
  refreshState();
  window.setInterval(refreshState, 500);
}
