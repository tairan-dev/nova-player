import { describe, expect, it } from "vitest";
import { VideoPlayer } from "../packages/player/src/player/VideoPlayer";
import type { Plugin } from "../packages/player/src/core/plugin";

const demoPlugin = (): Plugin =>
  ({
    name: "demo",
    version: "1.0.0",
    description: "declarative contributions",
    install: (): void => undefined,
    uninstall: (): void => undefined,
    hotkeys: [
      {
        id: "demo.gift",
        name: "G",
        desc: "Send gift",
        binding: { key: "g" },
        action: (): void => undefined,
      },
    ],
    menuItems: [
      {
        id: "demo.settings",
        position: 15,
        label: "Demo settings",
        onSelect: (): void => undefined,
      },
    ],
    slots: [
      {
        id: "plugin.demo.sendbar",
        slot: "controls.sendbar",
        content: "<i>demo</i>",
      },
    ],
  }) as unknown as Plugin;

const keydown = (key: string): KeyboardEvent =>
  ({
    key,
    code: "",
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
  }) as KeyboardEvent;

describe("插件协议 v2：声明式贡献", () => {
  it("注册即写入快捷键 / 菜单 / 有效插槽（无需 install 手动登记）", () => {
    const player = new VideoPlayer({
      src: "/sample.mp4",
      plugins: { list: [demoPlugin()] },
    });

    const hotkey = player.getHotkeys().find((item) => item.id === "demo.gift");
    expect(hotkey).toBeTruthy();
    expect(hotkey?.plugin).toBe("demo");
    expect(hotkey?.keyMatcher(keydown("g"))).toBe(true);
    expect(hotkey?.keyMatcher(keydown("h"))).toBe(false);

    expect(
      player.getMenuItems().some((item) => item.id === "demo.settings"),
    ).toBe(true);

    const slots = player.getEffectiveSlots();
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      id: "plugin.demo.sendbar",
      slot: "controls.sendbar",
      source: "plugin",
      plugin: "demo",
    });
  });

  it("开发者 ui.slots 覆盖插件默认内容", () => {
    const player = new VideoPlayer({
      src: "/sample.mp4",
      ui: {
        slots: [
          {
            id: "app.sendbar",
            slot: "plugin.demo.sendbar",
            content: "<b>app</b>",
          },
        ],
      },
      plugins: { list: [demoPlugin()] },
    });

    const slots = player.getEffectiveSlots();
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      id: "app.sendbar",
      slot: "controls.sendbar",
      source: "developer",
      pluginSlotId: "plugin.demo.sendbar",
    });
    expect(slots[0].content).toBe("<b>app</b>");
  });

  it("卸载插件后贡献全部回收", () => {
    const player = new VideoPlayer({
      src: "/sample.mp4",
      plugins: { list: [demoPlugin()] },
    });
    player.uninstallPlugin("demo");

    expect(player.getHotkeys().some((item) => item.id === "demo.gift")).toBe(false);
    expect(
      player.getMenuItems().some((item) => item.id === "demo.settings"),
    ).toBe(false);
    expect(player.getEffectiveSlots()).toHaveLength(0);
  });
});
