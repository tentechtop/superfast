import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  stat,
  symlink,
} from "node:fs/promises";
import { resolve, join, parse } from "node:path";
import { deletionPath } from "./cosmos/deletion.mjs";
import { NodeManager } from "./cosmos/manager.mjs";
async function fixture() {
  const stage = await mkdtemp(
      resolve("../superfast-node/tmp/superfast-stage-cosmos-deletion-"),
    ),
    data = join(stage, "panel"),
    home = join(stage, "node"),
    sibling = join(stage, "other");
  for (const dir of [data, home, sibling]) await mkdir(dir);
  await writeFile(join(data, "wallet-fixture"), "untouched");
  await writeFile(join(home, "ledger-fixture"), "disposable");
  await writeFile(join(sibling, "ledger-fixture"), "untouched");
  let stopped = 0;
  const controller = {
    owned: false,
    status: async () => ({ external: false }),
    stop: async () => {
      stopped++;
      controller.owned = false;
    },
  };
  const m = new NodeManager({
    dataDirectory: data,
    executable: resolve("../super-fast-cosmos/bin/superfastd.exe"),
    createController: () => controller,
  });
  m.profile.nodes = [
    {
      id: "node",
      name: "Test",
      home,
      chainId: "superfast-local-1",
      role: "full",
      ports: { comet: 34001, p2p: 34002, grpc: 34003, evm: 34004 },
    },
    {
      id: "other",
      name: "Other",
      home: sibling,
      ports: { comet: 34005, p2p: 34006, grpc: 34007, evm: 34008 },
    },
  ];
  await m.save(m.profile);
  return { stage, data, home, sibling, m, controller, stopped: () => stopped };
}
test("deletion rejects root, shared and protected trees and directory junctions", async () => {
  const f = await fixture();
  await assert.rejects(deletionPath(parse(f.stage).root), /根目录/);
  await assert.rejects(deletionPath(f.stage, { otherHomes: [f.home] }), /共用/);
  await assert.rejects(
    deletionPath(f.data, { protectedPaths: [f.data] }),
    /重叠/,
  );
  await symlink(f.sibling, join(f.home, "redirect"), "junction");
  await assert.rejects(deletionPath(f.home), /链接/);
  assert.equal(
    await readFile(join(f.sibling, "ledger-fixture"), "utf8"),
    "untouched",
  );
});
test("record removal stops owned children but preserves identity, ledger, logs and wallets", async () => {
  const f = await fixture();
  f.controller.owned = true;
  await f.m.deleteNode({ id: "node", mode: "record" });
  assert.equal(f.stopped(), 1);
  assert.equal(f.m.profile.nodes.length, 1);
  assert.equal(
    await readFile(join(f.home, "ledger-fixture"), "utf8"),
    "disposable",
  );
  assert.equal(
    await readFile(join(f.data, "wallet-fixture"), "utf8"),
    "untouched",
  );
});
test("destructive deletion requires exact name, verified retirement and preserves sibling/software data", async () => {
  const f = await fixture();
  await assert.rejects(
    f.m.deleteNode({ id: "node", name: "Wrong", mode: "data" }, async () => {}),
    /完整节点名称/,
  );
  await assert.rejects(
    f.m.deleteNode({ id: "node", name: "Test", mode: "data" }, async () => {
      throw new Error("validator still bonded");
    }),
    /bonded/,
  );
  assert.ok(await stat(f.home));
  await f.m.deleteNode(
    { id: "node", name: "Test", mode: "data" },
    async () => ({ height: "100", publicKey: "test-public-key" }),
  );
  await assert.rejects(stat(f.home), { code: "ENOENT" });
  assert.equal(
    await readFile(join(f.sibling, "ledger-fixture"), "utf8"),
    "untouched",
  );
  assert.equal(
    await readFile(join(f.data, "wallet-fixture"), "utf8"),
    "untouched",
  );
});
test("removed directory plus failed registry write persists a task and can be completed on retry", async () => {
  const f = await fixture(),
    save = f.m.save.bind(f.m);
  let fail = true;
  f.m.save = async (next) => {
    if (fail && next.nodes.length === 1) {
      fail = false;
      throw new Error("simulated registry interruption");
    }
    await save(next);
  };
  await assert.rejects(
    f.m.deleteNode({ id: "node", name: "Test", mode: "data" }, async () => ({
      height: "100",
    })),
    /删除未完成/,
  );
  assert.equal(f.m.node("node").deletion.status, "failed");
  await f.m.deleteNode({ id: "node", name: "Test", mode: "data" }, async () => {
    throw new Error("should not re-read deleted identity");
  });
  assert.equal(f.m.profile.nodes.length, 1);
});
