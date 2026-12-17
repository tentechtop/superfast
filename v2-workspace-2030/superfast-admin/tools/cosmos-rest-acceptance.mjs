// Real loopback-only node acceptance in a fresh isolated fixture, never user data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { NodeManager } from "../desktop/cosmos/manager.mjs";
import { allocatePorts } from "../desktop/cosmos/setup.mjs";

const stage = await mkdtemp(
  resolve("../superfast-node/tmp/superfast-stage-cosmos-rest-"),
);
const dataDirectory = join(stage, "panel");
await mkdir(dataDirectory);
const manager = new NodeManager({
  executable: resolve("../super-fast-cosmos/bin/superfastd.exe"),
  dataDirectory,
});
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, label) {
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    try {
      const result = await fn();
      if (result) return result;
    } catch {}
    await delay(400);
  }
  throw new Error(`Timed out: ${label}`);
}
async function assertFree(port) {
  const server = createServer();
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(port, "127.0.0.1", resolve),
  );
  await new Promise((resolve) => server.close(resolve));
}

const report = { stage, result: "RUNNING" };
console.log("REST acceptance stage:", stage);
try {
  await manager.createNetwork(stage, {
    name: "REST 隔离验收",
    count: 4,
    stake: "100000",
    password: randomBytes(24).toString("hex"),
  });
  const node = manager.profile.nodes[0];
  const configFile = join(node.home, "config", "app.toml");
  const originalConfig = await readFile(configFile, "utf8");
  assert.equal(manager.controllers.size, 0);
  assert.deepEqual((await manager.snapshot()).nodes[0].rest, {
    enabled: false,
    port: 1317,
  });
  const restPort = (await allocatePorts(manager.reserved())).evm;
  await manager.savePorts(node.id, node.ports, {
    enabled: true,
    port: restPort,
  });
  const reopened = new NodeManager({
    executable: manager.executable,
    dataDirectory,
  });
  await reopened.load();
  assert.deepEqual(reopened.node(node.id).rest, {
    enabled: true,
    port: restPort,
  });
  assert.equal(await readFile(configFile, "utf8"), originalConfig);

  await manager.startAll();
  await until(
    async () =>
      (await manager.snapshot()).nodes.every((n) => BigInt(n.height || 0) > 2n),
    "four nodes",
  );
  const endpoint = `http://127.0.0.1:${restPort}/cosmos/base/tendermint/v1beta1/node_info`;
  const info = await until(async () => {
    const response = await fetch(endpoint);
    if (!response.ok) return false;
    return response.json();
  }, "REST response");
  assert.equal(info.default_node_info.network, node.chainId);
  // Fetch rewrites Host to the URL host; native HTTP preserves this test header.
  const rejected = await new Promise((resolve, reject) => {
    get(
      {
        hostname: "127.0.0.1",
        port: restPort,
        path: "/cosmos/base/tendermint/v1beta1/node_info",
        headers: { Host: "untrusted.example" },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    ).on("error", reject);
  });
  assert.equal(rejected, 403);
  await manager.action(node.id, "restart");
  await until(async () => (await fetch(endpoint)).ok, "REST after restart");
  await manager.action(node.id, "stop");
  await manager.savePorts(node.id, node.ports, {
    enabled: false,
    port: restPort,
  });
  await manager.action(node.id, "start");
  await until(
    async () =>
      (await manager.controller(node.id).status(manager.node(node.id))).chain,
    "node without REST",
  );
  await assertFree(restPort);
  assert.equal(await readFile(configFile, "utf8"), originalConfig);
  report.chainId = node.chainId;
  report.restPort = restPort;
  report.restQuery = true;
  report.restartAndDisable = true;
  report.loopbackHostRejected = rejected;
  report.result = "PASS";
} catch (error) {
  report.result = "FAIL";
  report.error = error.message;
  throw error;
} finally {
  await manager.stopAll();
  for (const port of manager.profile.nodes.flatMap((n) =>
    Object.values(n.ports),
  ))
    await assertFree(port);
  if (report.restPort) await assertFree(report.restPort);
  report.allStopped = true;
  await writeFile(
    join(stage, "verification.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
}
