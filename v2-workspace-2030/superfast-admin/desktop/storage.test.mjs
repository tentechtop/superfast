import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  rename,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { ProfileStore } from "./profiles.mjs";

test("ledger selection persists outside app config and never rewrites existing profiles", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-storage-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = join(root, "app"),
    selected = join(root, "用户选择 账本盘");
  await mkdir(selected);
  const store = new ProfileStore(app, join(root, "runtime.exe"));
  await store.load();
  const original = join(root, "old-profile.json");
  const originalBytes =
    '{"extensions" : {"keep" :  [1, 2] }, "opaque":"identity stays here"}\n';
  await writeFile(original, originalBytes);
  await writeFile(
    join(app, "nodes.json"),
    JSON.stringify({
      nodes: [
        {
          id: "old",
          name: "Old node",
          rpc: "http://127.0.0.1:41001/",
          executable: join(root, "runtime.exe"),
          configPath: original,
          logsDirectory: join(root, "old-ledger", "logs"),
        },
      ],
    }),
  );
  await store.selectLedgerDirectory(selected);
  assert.equal(await readFile(original, "utf8"), originalBytes);
  const reopened = new ProfileStore(app, join(root, "runtime.exe"));
  await reopened.load();
  assert.equal(reopened.ledgerDirectory, store.ledgerDirectory);
  assert.equal(reopened.nodes[0].configPath, original);
  assert.equal(
    reopened.nodes[0].dataDirectory,
    dirname(reopened.nodes[0].logsDirectory),
  );
  assert.equal(await readFile(original, "utf8"), originalBytes);
});

test("cancellation, invalid locations and missing disks never create a C-drive fallback", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-storage-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProfileStore(
    join(root, "app"),
    join(root, "not-executed.exe"),
  );
  await store.load();
  await assert.rejects(store.import("not-used.json"), /选择账本/);
  await assert.rejects(store.selectLedgerDirectory("relative"), /绝对路径/);
  const folder = join(root, "selected");
  await mkdir(folder);
  await store.selectLedgerDirectory(folder);
  await rename(folder, join(root, "temporarily-unavailable"));
  await assert.rejects(store.import("not-used.json"));
  assert.equal(store.nodes.length, 0);
  assert.equal(store.ledgerDirectory, folder);
  store.pending = true;
  await assert.rejects(store.selectLedgerDirectory(root), /稍候/);
});
