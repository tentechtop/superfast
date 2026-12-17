import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  AppearanceStore,
  defaultAppearance,
  validateAppearance,
} from "./cosmos/appearance-store.mjs";

const stage = () =>
  mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-appearance-"));
const soft = {
  preset: "soft-dark",
  background: "#242827",
  surface: "#303733",
  text: "#d4dbd3",
  accent: "#a5beaa",
};
const light = {
  preset: "soft-light",
  background: "#e4e7dc",
  surface: "#f2f2e9",
  text: "#303832",
  accent: "#365d43",
};

test("appearance persists selected and custom colors across store instances", async () => {
  const dir = await stage(),
    first = new AppearanceStore(dir);
  assert.deepEqual((await first.load()).appearance, defaultAppearance);
  await first.save(soft);
  const second = new AppearanceStore(dir);
  assert.deepEqual((await second.load()).appearance, soft);
  const custom = { ...light, preset: "custom", accent: "#365D43" };
  assert.equal((await second.save(custom)).appearance.accent, "#365d43");
  assert.deepEqual((await new AppearanceStore(dir).load()).appearance, {
    ...custom,
    accent: "#365d43",
  });
});

test("invalid colors and unreadable combinations do not replace saved preferences", async () => {
  const dir = await stage(),
    store = new AppearanceStore(dir);
  await store.load();
  await store.save(light);
  const before = await readFile(join(dir, "appearance.json"), "utf8");
  for (const invalid of [
    { ...light, text: light.surface },
    { ...light, accent: light.background },
    { ...light, background: "red;display:none" },
    { ...light, extra: true },
  ])
    await assert.rejects(store.save(invalid));
  assert.equal(await readFile(join(dir, "appearance.json"), "utf8"), before);
  assert.deepEqual(store.get().appearance, light);
  assert.deepEqual(validateAppearance(defaultAppearance), defaultAppearance);
});

test("damaged preferences fall back without overwriting until explicitly saved", async () => {
  const dir = await stage(),
    file = join(dir, "appearance.json");
  await writeFile(file, "{invalid");
  const store = new AppearanceStore(dir),
    loaded = await store.load();
  assert.deepEqual(loaded.appearance, defaultAppearance);
  assert.match(loaded.warning, /保留/);
  assert.equal(await readFile(file, "utf8"), "{invalid");
  await store.save(defaultAppearance);
  assert.equal(store.get().warning, "");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), defaultAppearance);
});
