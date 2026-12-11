/**
 * 样式注入：把播放器全部 CSS 随 JS 包一起分发。
 *
 * `?inline` 让 Vite 在构建期把 SCSS 编译成字符串内联进 bundle，
 * 运行时幂等写入 `<style>`，因此不再产出独立的 style.css。
 */

import css from './style.scss?inline';

const STYLE_ID = 'nova-live-player-style';

/** 幂等注入播放器样式（SSR 环境为空操作）。 */
export function ensureLivePlayerStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.setAttribute('data-nova-live-css', '');
  style.textContent = css;
  document.head.appendChild(style);
}
