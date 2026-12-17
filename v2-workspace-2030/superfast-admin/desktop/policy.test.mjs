import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { trustedSender, validateSettings, loginItemPath } from "./policy.mjs";
import { ProfileStore, freePort } from "./profiles.mjs";
test("desktop IPC only accepts this window main frame and local origin", () => {
  const frame = { url: "http://127.0.0.1:40000/" },
    contents = { mainFrame: frame },
    window = { webContents: contents };
  assert.doesNotThrow(() =>
    trustedSender(
      { sender: contents, senderFrame: frame },
      window,
      "http://127.0.0.1:40000",
    ),
  );
  assert.throws(() =>
    trustedSender(
      { sender: {}, senderFrame: frame },
      window,
      "http://127.0.0.1:40000",
    ),
  );
  assert.throws(() =>
    trustedSender(
      { sender: contents, senderFrame: { ...frame } },
      window,
      "http://127.0.0.1:40000",
    ),
  );
  frame.url = "https://evil.example";
  assert.throws(() =>
    trustedSender(
      { sender: contents, senderFrame: frame },
      window,
      "http://127.0.0.1:40000",
    ),
  );
});
test("desktop preferences reject extra capabilities and non-booleans", () => {
  assert.deepEqual(
    validateSettings({ closeToTray: true, launchAtLogin: false }),
    { closeToTray: true, launchAtLogin: false },
  );
  for (const value of [
    null,
    {},
    [],
    { closeToTray: 1, launchAtLogin: false },
    { closeToTray: true, launchAtLogin: false, executable: "evil" },
  ])
    assert.throws(() => validateSettings(value));
});

test("portable login points to the outer executable, never its temporary extracted image", () => {
  assert.equal(
    loginItemPath(
      "C:/Temp/random/superfast Node.exe",
      "D:/Apps/superfast Portable.exe",
    ),
    "D:/Apps/superfast Portable.exe",
  );
  assert.equal(
    loginItemPath("C:/Programs/superfast Node.exe", undefined),
    "C:/Programs/superfast Node.exe",
  );
});
test("saved profiles use the bundled runtime; fresh install has no nodes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-profile-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bundled = join(root, "bundle", "superfast-node");
  const store = new ProfileStore(root, bundled);
  assert.deepEqual(await store.load(), []);
  await writeFile(
    join(root, "nodes.json"),
    JSON.stringify({
      nodes: [
        {
          id: "one",
          name: "one",
          rpc: "http://127.0.0.1:40000/",
          configPath: join(root, "new-profile", "node.json"),
          executable: join(root, "stale", "old-runtime"),
        },
      ],
    }),
  );
  const reopened = new ProfileStore(root, bundled);
  await reopened.load();
  assert.equal(reopened.nodes[0].executable, bundled);
  const first = await freePort(),
    second = await freePort([first]);
  assert.notEqual(first, second);
});
