// Real local stage acceptance. No signing keys or browser credentials are saved.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, sep, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { createAdminServer } from "../server/app.mjs";
import { validateNodes } from "../server/config.mjs";

const run = promisify(execFile);
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const nodeProject = join(workspace, "superfast-node");
const root = resolve(process.argv[2] || ".");
assert.ok(
  root.startsWith(join(nodeProject, "tmp") + sep) &&
    dirname(root) === join(nodeProject, "tmp") &&
    root.split(sep).at(-1).startsWith("superfast-stage-"),
  "Only a disposable stage is allowed",
);
const read = async (path) => JSON.parse(await readFile(path, "utf8"));
const manifest = await read(join(root, "manifest.json"));
assert.equal(resolve(manifest.root), root);
assert.ok(manifest.chain_id.startsWith("superfast-stage-"));
const contracts = await read(join(root, "contracts-report.json"));
assert.equal(contracts.complete, true);
const nodes = validateNodes({
  nodes: manifest.nodes.map((node) => ({
    id: `node${node.index}`,
    name: `Stage ${node.index}`,
    rpc: node.rpc,
    logsDirectory: join(root, "logs", `node${node.index}`),
    executable: join(root, "bin/superfast-node.exe"),
    configPath: node.config,
  })),
});
for (const node of nodes)
  assert.ok(resolve(node.configPath).startsWith(root + sep));
const app = createAdminServer(nodes);
await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${app.server.address().port}`;
const request = (path, init = {}) =>
  fetch(base + path, {
    ...init,
    headers: { Authorization: `Bearer ${app.token}`, ...init.headers },
  });
let id = 0;
async function rpc(node, method, params = []) {
  const requestID = ++id;
  const response = await request(`/api/nodes/${node}/rpc`, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: requestID, method, params }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.id, requestID);
  assert.equal(body.error, undefined);
  return body.result;
}
async function until(check, message) {
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    try {
      if (await check()) return;
    } catch {
      /* Node startup/recovery is asynchronous. */
    }
    await delay(400);
  }
  throw new Error(message);
}
const controller = async (action) =>
  run(
    "pwsh",
    [
      "-NoProfile",
      "-File",
      join(nodeProject, "tools/stage_hotstuff2.ps1"),
      "-Action",
      action,
      "-Root",
      root,
      "-Node",
      "4",
    ],
    { windowsHide: true, timeout: 30000 },
  );
const report = {
  chain_id: manifest.chain_id,
  started_at: new Date().toISOString(),
  complete: false,
  tests: [],
  scope:
    "Local HTTP API and process integration; no desktop/browser automation",
};
let displaced = false;
let stepsPassed = false;
try {
  assert.equal((await fetch(base + "/api/nodes")).status, 401);
  assert.equal(
    (
      await request("/api/nodes", {
        headers: { Origin: "http://evil.example" },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(base)).status, 200);
  const inventory = await (await request("/api/nodes")).json();
  assert.equal(inventory.nodes.length, 4);
  assert.ok(!JSON.stringify(inventory).includes(app.token));
  report.tests.push(
    "static build, session authentication, Origin rejection, four-node inventory",
  );
  for (const node of nodes) {
    const status = await rpc(node.id, "getNodeStatus");
    assert.equal(status.chain_id, manifest.chain_id);
    assert.ok(status.finalized_height > 0);
    for (const method of [
      "getHealth",
      "getConsensusStatus",
      "getMetrics",
      "getPeerNetwork",
      "getValidatorSet",
    ])
      await rpc(node.id, method);
    const logs = await (await request(`/api/nodes/${node.id}/logs`)).json();
    assert.ok(logs.entries.length > 0 && logs.entries.length <= 200);
    const parsed = logs.entries.filter((line) => line.trim()).map(JSON.parse);
    assert.ok(
      parsed.some((line) => line.context?.chain_id === manifest.chain_id),
    );
    const pairing = await rpc(node.id, "getValidatorPairing");
    assert.equal(pairing.enabled, false);
  }
  const signatures = contracts.transactions.map((tx) => tx.signature);
  assert.ok(signatures.length > 0);
  const transaction = await rpc("node1", "getTransaction", [signatures[0]]);
  assert.ok(transaction.execution_receipt);
  await rpc("node1", "getBlock", [transaction.slot]);
  report.tests.push(
    "six real RPC methods on four nodes, bounded structured logs, disabled pairing, historical receipt and block",
  );
  assert.equal(
    (await request("/api/nodes/node1/stop", { method: "POST" })).status,
    400,
  );
  assert.equal(
    (await request("/api/nodes/node1/start", { method: "POST" })).status,
    409,
  );
  await controller("Stop");
  displaced = true;
  assert.equal(
    (await request("/api/nodes/node4/start", { method: "POST" })).status,
    202,
  );
  await until(
    async () =>
      (await rpc("node4", "getNodeStatus")).finalized_height >=
      (await rpc("node1", "getNodeStatus")).finalized_height - 3,
    "Admin-started node did not catch up",
  );
  const owned = await (await request("/api/nodes")).json();
  assert.equal(owned.nodes[3].process.owned, true);
  assert.equal(
    (await request("/api/nodes/node4/stop", { method: "POST" })).status,
    200,
  );
  assert.equal(
    (await request("/api/nodes/node4/start", { method: "POST" })).status,
    202,
  );
  await until(
    async () => (await rpc("node4", "getHealth")).ok,
    "Second admin start did not become healthy",
  );
  report.tests.push(
    "external-process protection, already-online start rejection, owned start/catch-up/stop/restart",
  );
  stepsPassed = true;
} catch (error) {
  report.error = error.message;
  throw error;
} finally {
  let cleanupError;
  try {
    await app.close();
  } catch (error) {
    cleanupError = error;
  }
  try {
    if (displaced) {
      await controller("Start");
      await until(async () => {
        const response = await fetch(nodes[3].rpc, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: '{"jsonrpc":"2.0","id":1,"method":"getHealth","params":[]}',
          signal: AbortSignal.timeout(3000),
        });
        return (await response.json()).result?.ok;
      }, "Stage controller could not restore node4");
    }
    if (displaced)
      report.tests.push(
        "service-close stopped its child; stage controller restored a healthy node4",
      );
  } catch (error) {
    cleanupError ||= error;
  } finally {
    if (cleanupError) report.error = cleanupError.message;
    report.complete = stepsPassed && !cleanupError;
    report.finished_at = new Date().toISOString();
    await writeFile(
      join(root, "admin-report.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  }
  if (cleanupError) throw cleanupError;
}
