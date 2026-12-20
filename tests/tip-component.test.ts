// @vitest-environment node
import { describe, expect, it } from "vitest";
import { h, renderToString } from "@themelios/framework";
import { Tip } from "@themelios/ui";
import { Tip as NovaTip } from "../packages/player/src/index";

/**
 * Tip 面板浮层组件（@themelios/ui 独立组件）契约回归测试
 *
 * 背景：tip/toast 曾是命令式挂 body 的 PanelFloater，与播放器架构约定冲突；
 * 现已改为组件库里的独立声明式组件，渲染在使用方 VNode 树内。本测试锁定：
 * - Tip 在无浏览器全局（SSR）下可安全渲染（构造期不触碰 DOM）；
 * - 输出组件库风格类名（lui / lui-tip / lui-tip-bubble），尖角方向类默认 top；
 * - 从 @themelios/ui 与播放器公开出口拿到的为同一组件（出口透出未断链）。
 */
describe("Tip 面板浮层组件", () => {
  it("SSR 下渲染不抛错（构造期不触碰 document/window）", () => {
    expect(() => renderToString(h(Tip as never, {} as never))).not.toThrow();
  });

  it("渲染组件库风格类名与默认向上的气泡", () => {
    const html = renderToString(h(Tip as never, {} as never));
    expect(html).toContain("lui");
    expect(html).toContain("lui-tip");
    expect(html).toContain("lui-tip-bubble");
    // tip / toast 默认在锚点上方
    expect(html).toContain("lui-tip-top");
    // 隐藏态：首帧不可见，由 signal 驱动显现
    expect(html).not.toContain("lui-tip-visible");
  });

  it("播放器公开出口透出的 Tip 与组件库为同一实现", () => {
    expect(NovaTip).toBe(Tip);
  });

  it("className 业务附加类名透传到根节点", () => {
    const html = renderToString(
      h(Tip as never, { className: "nova-player-panel-tip" } as never),
    );
    expect(html).toContain("nova-player-panel-tip");
  });
});
