import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  readdir,
  stat,
  writeFile,
  utimes,
  mkdir,
  symlink,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { RollingLogs, validateLogSettings } from "./cosmos/logs.mjs";
const stage = async () =>
  mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-logs-"));
const files = async (dir) =>
  (await readdir(dir)).filter((n) => n.endsWith(".log"));
test("logs rotate by bytes without splitting UTF-8, cap total space and preserve unrelated files", async () => {
  const dir = await stage(),
    logs = new RollingLogs(dir, { fileMB: 1, days: 7, totalMB: 2 });
  await writeFile(join(dir, "notes.txt"), "keep");
  await writeFile(join(dir, "user.log"), "keep");
  const chunk = "节点正常运行\n".repeat(70000);
  await logs.write(chunk);
  await logs.write(chunk);
  await logs.close();
  const owned = (await files(dir)).filter((n) => n.startsWith("run-"));
  assert.ok(owned.length >= 2);
  let total = 0;
  for (const name of owned) {
    const bytes = await readFile(join(dir, name));
    assert.ok(bytes.length <= 1048576);
    total += bytes.length;
    assert.ok(!bytes.toString("utf8").includes("�"));
  }
  assert.ok(total <= 2 * 1048576);
  assert.equal(await readFile(join(dir, "notes.txt"), "utf8"), "keep");
  assert.equal(await readFile(join(dir, "user.log"), "utf8"), "keep");
});
test("retention uses last write time, works across reopening, and smaller settings apply immediately", async () => {
  const dir = await stage();
  const logs = new RollingLogs(dir, { fileMB: 2, days: 7, totalMB: 5 });
  await logs.write("x".repeat(3 * 1048576));
  await logs.close();
  const old = (await files(dir))[0];
  const past = new Date(Date.now() - 9 * 86400000);
  await utimes(join(dir, old), past, past);
  const reopened = new RollingLogs(dir, { fileMB: 2, days: 1, totalMB: 5 });
  await reopened.sweep();
  assert.ok(!(await files(dir)).includes(old));
  await reopened.configure({ fileMB: 1, days: 1, totalMB: 1 });
  await reopened.write("y".repeat(2 * 1048576));
  await reopened.close();
  const sizes = await Promise.all(
    (await files(dir)).map((n) => stat(join(dir, n))),
  );
  assert.ok(sizes.reduce((sum, s) => sum + s.size, 0) <= 1048576);
});
test("invalid policies and redirected log directories are rejected without touching target files", async () => {
  for (const v of [
    { fileMB: 0, days: 7, totalMB: 10 },
    { fileMB: 10, days: 0, totalMB: 100 },
    { fileMB: 10, days: 7, totalMB: 1 },
    { fileMB: 1, days: 1.5, totalMB: 2 },
  ])
    assert.throws(() => validateLogSettings(v));
  const root = await stage(),
    target = join(root, "target"),
    link = join(root, "redirect");
  await mkdir(target);
  await writeFile(join(target, "keep.txt"), "keep");
  await symlink(
    target,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  const logs = new RollingLogs(link);
  await assert.rejects(logs.write("must not write"), /不能指向/);
  assert.deepEqual(await readdir(target), ["keep.txt"]);
});
