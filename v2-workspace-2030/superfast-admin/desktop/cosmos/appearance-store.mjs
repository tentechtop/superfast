import { randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const defaultAppearance = Object.freeze({
  preset: "graphite",
  background: "#171717",
  surface: "#242424",
  text: "#d3d6d4",
  accent: "#a5c1aa",
});

const keys = ["accent", "background", "preset", "surface", "text"];
const presets = new Set(["graphite", "soft-dark", "soft-light", "custom"]);
const rgb = (value) =>
  value
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));
const mix = (a, b, fraction) =>
  "#" +
  rgb(a)
    .map((n, i) =>
      Math.round(n * (1 - fraction) + rgb(b)[i] * fraction)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const luminance = (color) => {
  const [r, g, b] = rgb(color).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

export function validateAppearance(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).sort().join() !== keys.join() ||
    !presets.has(value.preset) ||
    ![value.background, value.surface, value.text, value.accent].every(
      (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
    )
  )
    throw new Error("配色格式无效，请重新选择颜色。");
  const clean = Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      key === "preset" ? v : v.toLowerCase(),
    ]),
  );
  const { background, surface, text, accent } = clean;
  const raised = mix(surface, text, 0.07),
    selected = mix(surface, accent, 0.1),
    sidebar = mix(background, surface, 0.46),
    field = mix(background, surface, 0.45);
  if (
    [background, surface, raised, field, selected, sidebar].some(
      (c) => contrast(text, c) < 4.5,
    )
  )
    throw new Error("文字与背景的对比度太低，请调整背景、卡片或文字颜色。");
  if (
    [background, surface, raised, selected, sidebar].some(
      (c) => contrast(accent, c) < 4.5,
    )
  )
    throw new Error("强调色与背景的对比度太低，请调整强调色或背景颜色。");
  return clean;
}

export class AppearanceStore {
  constructor(dataDirectory) {
    this.file = join(dataDirectory, "appearance.json");
    this.value = { ...defaultAppearance };
    this.warning = "";
  }
  async load() {
    try {
      const raw = await readFile(this.file, "utf8");
      if (raw.length > 4096) throw new Error("配色文件过大。");
      this.value = validateAppearance(JSON.parse(raw));
    } catch (error) {
      if (error.code !== "ENOENT")
        this.warning =
          "已保存的配色无法读取，当前使用默认配色。原文件会保留，保存新配色后才会更新。";
    }
    return this.get();
  }
  get() {
    return { appearance: { ...this.value }, warning: this.warning };
  }
  async save(value) {
    const clean = validateAppearance(value);
    const temp = this.file + "." + randomUUID() + ".tmp";
    await writeFile(temp, JSON.stringify(clean, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    try {
      await rename(temp, this.file);
    } finally {
      await unlink(temp).catch(() => {});
    }
    this.value = clean;
    this.warning = "";
    return this.get();
  }
}
