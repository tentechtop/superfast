import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeLauncher, publicNetwork } from "./network.mjs";

const manifest = JSON.stringify({
  ready: true,
  chain_id: "superfast-stage-test",
  chain_identity_hash: "public-identity",
  network_parameters: { version: 2, consensus_protocol: "hotstuff2_v1" },
  bootstrap_peers: [{ peer_id: "public-peer", ip: "127.0.0.1", port: 41000 }],
});

test("unassigned networks never create a profile or launch a process", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-network-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "default-network.json");
  let calls = 0;
  const launcher = new NodeLauncher(
    {
      nodes: [],
      import() {
        calls++;
      },
    },
    {
      start() {
        calls++;
      },
    },
    path,
  );
  assert.deepEqual(await launcher.network(), { available: false });
  await assert.rejects(launcher.run(), /网络尚未开放/);
  await writeFile(path, '{"ready":false}\n');
  await assert.rejects(launcher.run(), /网络尚未开放/);
  assert.equal(calls, 0);
});

test("first run coalesces clicks, preserves installed source and reuses saved profile", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-network-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "default-network.json");
  await writeFile(path, manifest);
  let imports = 0,
    starts = 0,
    owned = false;
  const node = { id: "one", chainID: "superfast-stage-test" };
  const store = {
    nodes: [],
    async import(source) {
      assert.equal(source, path);
      imports++;
      await new Promise((resolve) => setImmediate(resolve));
      this.nodes.push(node);
      return node;
    },
  };
  const launcher = new NodeLauncher(
    store,
    {
      status: () => ({ owned }),
      async start(candidate) {
        assert.equal(candidate, node);
        starts++;
        owned = true;
      },
    },
    path,
  );
  assert.equal(imports, 0);
  assert.deepEqual(await launcher.network(), {
    available: true,
    chainID: node.chainID,
  });
  const [first, second] = await Promise.all([launcher.run(), launcher.run()]);
  assert.deepEqual(first, second);
  assert.equal(imports, 1);
  assert.equal(starts, 1);
  await launcher.run();
  assert.equal(starts, 1);
  owned = false;
  await launcher.run();
  assert.equal(imports, 1);
  assert.equal(starts, 2);
});

test("public bundle rejects private data, duplicate fields and wrong protocols", () => {
  for (const key of [
    "seed",
    "peer_seed",
    "private_key",
    "mnemonic",
    "admin_token",
  ]) {
    const value = JSON.parse(manifest);
    value.genesis = { nested: { [key]: "never-package" } };
    assert.throws(() => publicNetwork(JSON.stringify(value)), /密钥或凭据/);
  }
  assert.throws(() =>
    publicNetwork(
      manifest.replace('"ready":true', '"ready":true,"ready":false'),
    ),
  );
  assert.throws(
    () => publicNetwork(manifest.replace("hotstuff2_v1", "legacy")),
    /HotStuff-2/,
  );
});

test("failed core validation is retryable and never starts an unvalidated node", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-network-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "default-network.json");
  await writeFile(path, manifest);
  let imports = 0,
    starts = 0;
  const launcher = new NodeLauncher(
    {
      nodes: [],
      async import() {
        imports++;
        throw new Error("core rejected network identity");
      },
    },
    {
      async start() {
        starts++;
      },
    },
    path,
  );
  await assert.rejects(launcher.run(), /core rejected/);
  await assert.rejects(launcher.run(), /core rejected/);
  assert.equal(imports, 2);
  assert.equal(starts, 0);
});
