// Real local API/managed-process acceptance. No installed application, desktop
// automation, old chain, public endpoint, or original wallet is accessed.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:net";
import { ProfileStore } from "../desktop/profiles.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { BootstrapNetworks } from "../desktop/bootstrap.mjs";
import { Processes } from "../server/processes.mjs";
import { createAdminServer } from "../server/app.mjs";
import { listenLoopback } from "../server/ports.mjs";

const root = resolve(process.argv[2] || ""),
  core = resolve(process.argv[3] || "");
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
await mkdir(root);
const ledger = join(root, "独立账本 带空格"),
  appData = join(root, "临时面板配置");
await mkdir(ledger);
const store = new ProfileStore(appData, core);
await store.load();
await store.selectLedgerDirectory(ledger);
const wallets = new WalletVault(appData),
  password = randomBytes(24).toString("base64"),
  draft = await wallets.prepareMnemonic({
    name: "Synthetic API control owner",
    password,
    wordCount: 24,
  });
const wallet = await wallets.confirmMnemonic({
  draftID: draft.draftID,
  answers: draft.challenge.map((i) => draft.mnemonic.split(" ")[i]),
});
const processes = new Processes({ managed: true }),
  manager = new BootstrapNetworks(store, wallets, processes);
await manager.load();
const report = {
  complete: false,
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  checks: {},
  scope:
    "Real authenticated loopback management API and four fresh synthetic nodes. React interaction is covered separately by DOM tests. No installer execution, desktop automation, old chain or user keys.",
};
let service,
  ports = [],
  blocker;
const pathKey =
    Object.keys(process.env).find((s) => s.toLowerCase() === "path") || "PATH",
  oldPath = process.env[pathKey];
process.env[pathKey] =
  `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const network = await manager.create({
    name: "卡片启停真实验收",
    walletID: wallet.id,
  });
  const connection = manager.connection(
    network.id,
    manager.get(network.id).nodes[0].id,
  );
  for (let i = 0; i < 3; i++) await manager.join({ connection });
  for (const n of manager.get(network.id).nodes)
    await manager.register({ id: network.id, nodeID: n.id, password });
  const r = manager.get(network.id);
  assert.equal(r.state, "ready");
  const nodes = manager.profiles(r),
    target = nodes[1];
  ports = r.nodes.flatMap((n) => [n.rpcPort, n.p2pPort]);
  report.chainID = r.nodes[0].profile.chainID;
  report.chainIdentity = r.manifest.chain_identity_hash;
  service = createAdminServer(store.nodes, {
    processes,
    beforeControl: () => {
      if (store.pending) throw new Error("正在准备配置");
    },
  });
  await listenLoopback(service.server);
  const port = service.server.address().port;
  ports.push(port);
  const origin = `http://127.0.0.1:${port}`;
  const request = async (path, body) => {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${service.token}`,
        Origin: origin,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(25000),
    });
    return { status: response.status, body: await response.json() };
  };
  const control = (n, action) => request(`/api/nodes/${n.id}/${action}`, {});
  const rpc = async (n, method, params = []) => {
    const response = await request(`/api/nodes/${n.id}/rpc`, {
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    });
    assert.equal(response.status, 200);
    if (response.body.error) throw new Error(response.body.error.message);
    return response.body.result;
  };
  let inventory = await request("/api/nodes");
  assert.equal(inventory.body.nodes.length, 4);
  assert(inventory.body.nodes.every((n) => n.process.owned));
  const initial = await rpc(nodes[0], "getNodeStatus");
  report.initialFinalizedHeight = Number(initial.finalized_height);
  assert(report.initialFinalizedHeight > 0);
  assert.equal((await control(target, "stop")).status, 200);
  inventory = await request("/api/nodes");
  assert.equal(
    inventory.body.nodes.find((n) => n.id === target.id).process.owned,
    false,
  );
  assert(
    inventory.body.nodes
      .filter((n) => n.id !== target.id)
      .every((n) => n.process.owned),
  );
  report.checks.directStopOnlyStopsTheTargetNode = true;
  assert.equal((await control(target, "start")).status, 202);
  const duplicate = await control(target, "start");
  assert(
    duplicate.status >= 400 && duplicate.status < 500 && duplicate.body.error,
  );
  report.checks.directStartWorksAndRepeatedStartIsRejected = true;
  const beforeRestart = (await request("/api/nodes")).body.nodes;
  const configHash = createHash("sha256")
    .update(await readFile(target.configPath))
    .digest("hex");
  assert.equal((await control(target, "restart")).status, 202);
  const afterRestart = (await request("/api/nodes")).body.nodes;
  assert.notEqual(
    afterRestart.find((n) => n.id === target.id).process.pid,
    beforeRestart.find((n) => n.id === target.id).process.pid,
  );
  for (const n of afterRestart.filter((n) => n.id !== target.id))
    assert.equal(
      n.process.pid,
      beforeRestart.find((v) => v.id === n.id).process.pid,
    );
  assert.equal(
    createHash("sha256")
      .update(await readFile(target.configPath))
      .digest("hex"),
    configHash,
  );
  report.checks.restartOnlyReplacesTargetProcessAndPreservesConfigAndIdentity = true;
  const stopped = await Promise.all(nodes.map((n) => control(n, "stop")));
  assert(stopped.every((s) => s.status === 200));
  assert(
    (await request("/api/nodes")).body.nodes.every((n) => !n.process.owned),
  );
  report.checks.fourIndependentStopRequestsSafelyCloseAllOwnedNodes = true;
  const targetPort = r.nodes[1].rpcPort;
  blocker = createServer((socket) => socket.destroy());
  await new Promise((done, fail) => {
    blocker.once("error", fail);
    blocker.listen(targetPort, "127.0.0.1", done);
  });
  const blocked = await control(target, "start");
  assert(blocked.status >= 400);
  assert(blocked.body.error);
  assert(
    (await request("/api/nodes")).body.nodes.every((n) => !n.process.owned),
  );
  await new Promise((done) => blocker.close(done));
  blocker = undefined;
  const started = await Promise.all(nodes.map((n) => control(n, "start")));
  assert(started.every((s) => s.status === 202));
  report.checks.busyPortReportsErrorWithoutStartingOtherNodesAndRetrySucceeds = true;
  let recovered = false;
  for (let i = 0; i < 100; i++) {
    try {
      const states = await Promise.all(
        nodes.map((n) => rpc(n, "getNodeStatus")),
      );
      if (
        states.every(
          (s) =>
            s.chain_identity_hash === report.chainIdentity &&
            Number(s.finalized_height) > report.initialFinalizedHeight,
        )
      ) {
        recovered = true;
        break;
      }
    } catch {}
    await sleep(200);
  }
  assert(recovered);
  report.checks.APIStartAfterStopReusesSameGenesisIdentityAndLedger = true;
  for (const n of store.nodes) {
    assert(n.dataDirectory.startsWith(ledger));
    await access(join(n.dataDirectory, "CURRENT"));
  }
  report.checks.realLedgersRemainInTheSelectedDirectory = true;
  report.complete = true;
} finally {
  if (blocker) await new Promise((done) => blocker.close(done));
  if (service) await service.close();
  else await processes.close(store.nodes);
  process.env[pathKey] = oldPath;
  for (const port of ports) {
    const probe = createServer();
    await new Promise((done, fail) => {
      probe.once("error", fail);
      probe.listen(port, "127.0.0.1", done);
    });
    await new Promise((done) => probe.close(done));
  }
  report.checks.allOwnedNodesAndManagementServiceStoppedAndPortsReleased = true;
  report.ports = ports;
  report.checkedAt = new Date().toISOString();
  await writeFile(
    join(root, "panel-controls-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(JSON.stringify(report, null, 2));
