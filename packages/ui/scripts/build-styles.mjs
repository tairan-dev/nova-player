/**
 * ============================================
 * @themelios/ui 样式构建（按组件独立产出）
 * ============================================
 * 产物：
 * - dist/components/<Component>.css   每个组件一份独立样式（含主题变量 + 基础布局 + 组件规则）
 * - dist/style.css                    全量样式（向后兼容 `import "@themelios/ui/style.css"`）
 *
 * 每份组件 CSS 都自带 variables/base，单独引入即可正确渲染，不依赖全量 style.css。
 */
import { compile, compileString } from "sass";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const stylesDir = join(__dirname, "../src/styles");
const distDir = join(__dirname, "../dist");
const componentsDir = join(distDir, "components");

/**
 * 组件名 → styles/components 下的 scss partial
 * 与 src/styles/index.scss 的组件清单保持一致（21 个）
 */
const COMPONENT_STYLES = [
  ["Button", "button"],
  ["Checkbox", "checkbox"],
  ["CircleProgress", "circle-progress"],
  ["CloseButton", "close-button"],
  ["Collapse", "collapse"],
  ["ColorPicker", "color-picker"],
  ["DanmakuSwitch", "danmaku-switch"],
  ["Dialog", "dialog"],
  ["Dropdown", "dropdown"],
  ["DynamicPanel", "dynamic-panel"],
  ["Input", "input"],
  ["LongList", "long-list"],
  ["Menu", "menu"],
  ["Panel", "panel"],
  ["Progress", "progress"],
  ["Radio", "radio"],
  ["Select", "select"],
  ["Slider", "slider"],
  ["SvgIcon", "svg-icon"],
  ["LottieIcon", "lottie-icon"],
  ["Swiper", "swiper"],
  ["Switch", "switch"],
  ["Tabs", "tabs"],
  ["Tip", "tip"],
];

/** 每份组件样式共用的前置：主题变量 + mixins + 基础布局 */
const PRELUDE = [
  '@use "variables" as *;',
  '@use "mixins" as *;',
  '@use "base";',
  "",
].join("\n");

/** 压缩输出，不生成 sourcemap / @charset（样式源码无非 ASCII 输出） */
const COMPILE_OPTIONS = {
  style: "compressed",
  sourceMap: false,
  charset: false,
  loadPaths: [stylesDir],
};

async function main() {
  await mkdir(componentsDir, { recursive: true });

  for (const [name, partial] of COMPONENT_STYLES) {
    const source = `${PRELUDE}@use "components/${partial}";\n`;
    const { css } = compileString(source, COMPILE_OPTIONS);
    await writeFile(join(componentsDir, `${name}.css`), css, "utf8");
  }

  const full = compile(join(stylesDir, "index.scss"), COMPILE_OPTIONS);
  await writeFile(join(distDir, "style.css"), full.css, "utf8");

  console.log(
    `[themelios/ui] per-component css: ${COMPONENT_STYLES.length} files -> dist/components/*.css`,
  );
  console.log("[themelios/ui] full css: dist/style.css");
}

main().catch((error) => {
  console.error("[themelios/ui] build styles failed:", error);
  process.exitCode = 1;
});
