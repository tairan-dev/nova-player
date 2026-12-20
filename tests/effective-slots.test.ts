import { describe, expect, it } from "vitest";
import { h } from "@themelios/framework";
import {
  findReplaceSlot,
  resolveEffectiveSlots,
  type PluginSlotItem,
  type SlotEntry,
} from "../packages/player/src/types/slots";

const pluginSendBar: PluginSlotItem = {
  id: "plugin.danmaku.sendbar",
  slot: "controls.sendbar",
  content: () => h("i", {}, "plugin-default"),
  plugin: "danmaku",
};

describe("resolveEffectiveSlots 统一插槽解析", () => {
  it("无开发者覆盖时输出插件默认内容", () => {
    const result = resolveEffectiveSlots([pluginSendBar], []);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "plugin.danmaku.sendbar",
      slot: "controls.sendbar",
      source: "plugin",
      plugin: "danmaku",
      pluginSlotId: "plugin.danmaku.sendbar",
    });
    expect(result[0].content).toBe(pluginSendBar.content);
  });

  it("开发者 slot 命中插件 id 时抑制默认内容，沿用位置与替换模式", () => {
    const pluginItem: PluginSlotItem = {
      id: "plugin.subtitle.menu",
      slot: "controls.right.start",
      replace: "subtitle",
      replacePanel: "custom",
      content: () => h("b", {}, "plugin-menu"),
      plugin: "subtitle",
    };
    const developer: SlotEntry = {
      id: "app.subtitle",
      slot: "plugin.subtitle.menu",
      order: 3,
      content: () => h("em", {}, "app-menu"),
    };

    const result = resolveEffectiveSlots([pluginItem], [developer]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "app.subtitle",
      slot: "controls.right.start",
      order: 3,
      replace: "subtitle",
      replacePanel: "custom",
      source: "developer",
      plugin: "subtitle",
      pluginSlotId: "plugin.subtitle.menu",
    });
    expect(result[0].content).toBe(developer.content);
  });

  it("插件 content 为空时仍可作为开发者扩展位", () => {
    const empty: PluginSlotItem = {
      id: "plugin.danmaku.extra",
      slot: "video.overlay",
      order: 5,
      plugin: "danmaku",
    };
    const developer: SlotEntry = {
      id: "app.extra",
      slot: "plugin.danmaku.extra",
      content: () => h("u", {}, "app-extra"),
    };

    expect(resolveEffectiveSlots([empty], [])).toHaveLength(0);
    const result = resolveEffectiveSlots([empty], [developer]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      slot: "video.overlay",
      order: 5,
      source: "developer",
      pluginSlotId: "plugin.danmaku.extra",
    });
  });

  it("开发者普通区域条目保留，并排在插件解析项之前", () => {
    const developer: SlotEntry = {
      id: "app.overlay",
      slot: "video.overlay",
      content: () => h("s", {}, "app"),
    };
    const result = resolveEffectiveSlots(
      [{ id: "plugin.x.layer", slot: "video.overlay", content: "x", plugin: "x" }],
      [developer],
    );
    expect(result.map((entry) => entry.id)).toEqual(["app.overlay", "plugin.x.layer"]);
    expect(result[0].source).toBe("developer");
  });

  it("多个开发者条目覆盖同一插件项时按 order 排序，并叠加插件 order", () => {
    const item: PluginSlotItem = {
      id: "plugin.danmaku.sendbar",
      slot: "controls.sendbar",
      order: 10,
      content: "default",
      plugin: "danmaku",
    };
    const result = resolveEffectiveSlots([item], [
      { id: "b", slot: "plugin.danmaku.sendbar", order: 2, content: "B" },
      { id: "a", slot: "plugin.danmaku.sendbar", order: 1, content: "A" },
    ]);
    expect(result.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result[0].order).toBe(11);
    expect(result[1].order).toBe(12);
  });

  it("运行时 defineSlot 项与插件项共用解析，未覆盖时标识 runtime", () => {
    const runtime: PluginSlotItem = {
      id: "plugin.dynamic.widget",
      slot: "top.end",
      content: "runtime",
    };
    const result = resolveEffectiveSlots([], [], [runtime]);
    expect(result[0]).toMatchObject({
      id: "plugin.dynamic.widget",
      source: "runtime",
    });
  });

  it("开发者 replace 条目优先于插件 replace 条目", () => {
    const pluginReplace: PluginSlotItem = {
      id: "plugin.subtitle.menu",
      slot: "controls.right.start",
      replace: "subtitle",
      replacePanel: "native",
      content: "plugin-icon",
      plugin: "subtitle",
    };
    const developer: SlotEntry = {
      id: "app.icon",
      slot: "controls.right.start",
      replace: "subtitle",
      replacePanel: "native",
      content: "app-icon",
    };
    const result = resolveEffectiveSlots([pluginReplace], [developer]);
    expect(findReplaceSlot(result, "subtitle", "native")?.id).toBe("app.icon");
  });
});
