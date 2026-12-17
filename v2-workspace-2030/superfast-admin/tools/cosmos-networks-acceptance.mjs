import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { NodeManager } from "../desktop/cosmos/manager.mjs";

// Only disposable local networks and newly generated fixture identities are used.
const stage = await mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-networks-"));
const dataDirectory = join(stage, "panel");
await mkdir(dataDirectory);
const manager = new NodeManager({
  executable: resolve("../super-fast-cosmos/bin/superfastd.exe"),
  dataDirectory,
});
const password = randomBytes(24).toString("hex");
const report = { stage, result: "RUNNING" };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, label) {
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    if (await fn()) return;
    await delay(500);
  }
  throw new Error("Timed out waiting for " + label);
}
console.log("Networks stage:", stage);
try {
  for (const name of ["隔离网络甲", "隔离网络乙"]) {
    await manager.createNetwork(stage, { name, count: 4, stake: "100000", password });
  }
  let groups = (await manager.snapshot()).nodeGroups;
  assert.equal(groups.length, 2);
  assert.ok(groups.every((g) => g.verified && g.nodeIds.length === 4));
  const targets = groups.map((g) => ({ key: g.key, nodeIds: g.nodeIds }));
  await assert.rejects(
    manager.startNodeGroup({ ...targets[0], nodeIds: targets[0].nodeIds.slice(1) }),
    /发生变化/,
  );
  for (const [i, target] of targets.entries()) {
    await manager.startNodeGroup(target);
    await until(async () => {
      const snapshot = await manager.snapshot();
      return target.nodeIds.every((id) => {
        const node = snapshot.nodes.find((n) => n.id === id);
        return node?.owned && node.chain === node.chainId && BigInt(node.height || "0") >= 2n;
      });
    }, "network " + (i + 1));
    const snapshot = await manager.snapshot();
    assert.ok(targets[1 - i].nodeIds.every((id) => !snapshot.nodes.find((n) => n.id === id).owned));
    await manager.stopNodeGroup(target);
    assert.ok(target.nodeIds.every((id) => !manager.controller(id).owned));
  }
  report.networks = groups.map(({ chainId, genesisSHA256, nodeIds }) => ({ chainId, genesisSHA256, nodeCount: nodeIds.length }));
  report.scopedStartAndStop = true;
  report.staleMembershipRejected = true;
  report.result = "PASS";
} catch (error) {
  report.result = "FAIL";
  report.error = error.message;
  throw error;
} finally {
  await manager.stopAll();
  for (const port of manager.profile.nodes.flatMap((n) => Object.values(n.ports))) {
    const server = createServer();
    await new Promise((yes, no) => server.once("error", no).listen(port, "127.0.0.1", yes));
    await new Promise((yes) => server.close(yes));
  }
  report.portsReleased = manager.profile.nodes.length * 4;
  await writeFile(join(stage, "verification.json"), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report));
