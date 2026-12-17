// An explicitly authorized physical Android shell node. Fresh directory only;
// authenticated P2P over temporary USB ADB loopback tunnels, never public ports.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join, basename, dirname } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { ProfileStore, freePort } from "../desktop/profiles.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { BootstrapNetworks } from "../desktop/bootstrap.mjs";
import { Processes } from "../server/processes.mjs";

const [rootArg, windowsArg, armArg, device, mode] = process.argv.slice(2);
assert(!mode || mode === "--termux");
const termux = mode === "--termux";
const root = resolve(rootArg),
  windows = resolve(windowsArg),
  arm = resolve(armArg);
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
assert(/^[a-zA-Z0-9]+$/.test(device));
const prior = JSON.parse(await readFile(join(root, "acceptance.json"), "utf8"));
assert.equal(prior.complete, true);
const digest = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
assert.equal(await digest(windows), prior.coreSHA256);
const suffix = randomBytes(12).toString("hex");
const remote = `${termux ? "/data/data/com.termux/files/home" : "/data/local/tmp"}/superfast-stage-${suffix}`;
const adb = (...args) =>
  execFileSync("adb", ["-s", device, ...args], {
    windowsHide: true,
    encoding: "utf8",
    timeout: 30000,
    maxBuffer: 1 << 20,
  }).trim();
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const command = (value) =>
  termux
    ? `run-as com.termux /data/data/com.termux/files/usr/bin/bash --noprofile --norc -c ${quote("export PATH=/data/data/com.termux/files/usr/bin:/system/bin; " + value)}`
    : value;
const shell = (value) => adb("shell", command(value));
const rpcPort = await freePort(),
  p2pPort = await freePort([rpcPort]);
const store = new ProfileStore(join(root, "面板配置 带空格"), windows);
await store.load();
const processes = new Processes({ managed: true });
const manager = new BootstrapNetworks(
  store,
  new WalletVault(store.root),
  processes,
);
await manager.load();
assert.equal(manager.records.length, 1);
const network = manager.records[0];
assert.equal(network.state, "ready");
const forwards = [],
  reverses = [];
let child,
  phoneError = "";
const report = {
  complete: false,
  remoteDirectory: remote,
  scope: `Physical Android arm64 ${termux ? "Termux app UID" : "ADB shell"} full node. USB ADB loopback tunnels; no APK, WAN, NAT, public network or phone validator claim.`,
  termux,
  armSHA256: await digest(arm),
  windowsSHA256: await digest(windows),
  rpcPort,
  p2pPort,
  checks: {},
};
const rpc = async (url, method, params = []) => {
  const response = await fetch(url, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(2000),
  });
  const value = await response.json();
  if (value.error) throw new Error(value.error.message);
  return value.result;
};
const waitFor = async (fn, timeout = 30000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null)
      throw new Error(`Phone node exited: ${phoneError}`);
    try {
      const value = await fn();
      if (value) return value;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Phone acceptance timed out");
};
const stopPhone = async () => {
  if (!child) return;
  const current = child;
  if (current.exitCode !== null) {
    child = undefined;
    return;
  }
  await new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error("Phone managed EOF shutdown timed out")),
      15000,
    );
    current.once("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? done() : fail(new Error(`Phone shell exit ${code}`));
    });
    if (current.exitCode !== null) {
      clearTimeout(timer);
      current.exitCode === 0
        ? done()
        : fail(new Error(`Phone shell exit ${current.exitCode}`));
    } else current.stdin.end();
  });
  child = undefined;
};
try {
  report.abi = adb("shell", "getprop ro.product.cpu.abi");
  report.androidAPI = Number(adb("shell", "getprop ro.build.version.sdk"));
  assert.equal(report.abi, "arm64-v8a");
  shell(`mkdir ${remote}`);
  if (termux) {
    const upload = `/data/local/tmp/superfast-stage-upload-${suffix}`;
    adb("shell", `mkdir ${upload}`);
    adb("push", arm, `${upload}/superfast-node`);
    adb("push", join(root, "public-network.json"), `${upload}/network.json`);
    shell(
      `cp ${upload}/superfast-node ${remote}/superfast-node; cp ${upload}/network.json ${remote}/network.json`,
    );
    report.termuxUID = Number(shell("id -u"));
  } else {
    adb("push", arm, `${remote}/superfast-node`);
    adb("push", join(root, "public-network.json"), `${remote}/network.json`);
  }
  shell(`chmod 700 ${remote}/superfast-node`);
  shell(
    `${remote}/superfast-node -init-desktop ${remote}/profile -network-manifest ${remote}/network.json -rpc-port ${rpcPort} -p2p-port ${p2pPort}`,
  );
  shell(
    `${remote}/superfast-node -config ${remote}/profile/node.json -check-config`,
  );
  const configHash = shell(`sha256sum ${remote}/profile/node.json`).split(
    /\s/,
  )[0];
  for (const n of network.nodes) {
    adb("reverse", "--no-rebind", `tcp:${n.p2pPort}`, `tcp:${n.p2pPort}`);
    reverses.push(n.p2pPort);
  }
  for (const p of [rpcPort, p2pPort]) {
    adb("forward", "--no-rebind", `tcp:${p}`, `tcp:${p}`);
    forwards.push(p);
  }
  await manager.resume(network.id);
  const validator = manager.profiles(network)[0];
  const status = await rpc(validator.rpc, "getNodeStatus");
  const slot = Number(status.finalized_slot);
  report.targetFinalizedHeight = Number(status.finalized_height);
  assert(Number.isSafeInteger(slot) && Number(status.finalized_height) > 0);
  const canonical = await rpc(validator.rpc, "getBlock", [slot]);
  assert(canonical.blockhash && canonical.state_root);
  const startPhone = async () => {
    child = spawn(
      "adb",
      [
        "-s",
        device,
        "shell",
        "-T",
        command(
          `cat | env LOG_CONSOLE=false ${remote}/superfast-node -config ${remote}/profile/node.json -managed`,
        ),
      ],
      { windowsHide: true, shell: false, stdio: ["pipe", "ignore", "pipe"] },
    );
    child.stdin.on("error", () => {});
    phoneError = "";
    child.stderr.on("data", (v) => {
      phoneError = (phoneError + v).slice(-1000);
    });
    await new Promise((done, fail) => {
      child.once("spawn", done);
      child.once("error", fail);
    });
    try {
      await waitFor(async () => {
        const state = await rpc(`http://127.0.0.1:${rpcPort}`, "getNodeStatus");
        report.observedPhoneHeight = Number(state.finalized_height);
        report.observedPhoneChainIdentity = state.chain_identity_hash;
        return (
          state.chain_identity_hash === prior.chainIdentity &&
          Number(state.finalized_height) >= Number(status.finalized_height)
        );
      }, 180000);
    } catch (error) {
      if (child.exitCode !== null)
        throw new Error(`Phone node exited: ${phoneError}`);
      throw error;
    }
  };
  for (let cycle = 0; cycle < 2; cycle++) {
    await startPhone();
    const block = await rpc(`http://127.0.0.1:${rpcPort}`, "getBlock", [slot]);
    assert.equal(block.blockhash, canonical.blockhash);
    assert.equal(block.state_root, canonical.state_root);
    await stopPhone();
    assert.equal(
      shell(`sha256sum ${remote}/profile/node.json`).split(/\s/)[0],
      configHash,
    );
  }
  report.chainID = prior.chainID;
  report.commonBlock = canonical.blockhash;
  report.commonStateRoot = canonical.state_root;
  report.checks = {
    nativeArm64NodeRuns: true,
    sameFinalizedBlockAndStateRootAsWindows: true,
    managedEOFShutdownTwice: true,
    sameIdentityConfigAndLedgerReopened: true,
  };
  report.complete = true;
} catch (error) {
  report.failure = error.message;
  throw error;
} finally {
  try {
    await stopPhone();
  } finally {
    await processes.close(store.nodes);
    for (const p of reverses) adb("reverse", "--remove", `tcp:${p}`);
    for (const p of forwards) adb("forward", "--remove", `tcp:${p}`);
  }
  for (const p of [
    ...forwards,
    ...network.nodes.flatMap((n) => [n.rpcPort, n.p2pPort]),
  ]) {
    const probe = createServer();
    await new Promise((done, fail) => {
      probe.once("error", fail);
      probe.listen(p, "127.0.0.1", done);
    });
    await new Promise((done) => probe.close(done));
  }
  const phoneRPC = adb(
    "shell",
    `curl --silent --connect-timeout 1 --max-time 2 http://127.0.0.1:${rpcPort}/ >/dev/null; echo $?`,
  );
  assert.equal(phoneRPC, "7");
  for (const port of [rpcPort, p2pPort])
    assert.equal(
      adb(
        "shell",
        `toybox nc -z -w 1 127.0.0.1 ${port} >/dev/null 2>&1; echo $?`,
      ),
      "1",
    );
  report.checks.testProcessesStoppedTunnelsRemovedAndHostPortsReleased = true;
  report.checks.phoneRPCRefusesConnectionsAfterExit = true;
  report.checks.phoneRPCAndP2PRefuseConnectionsAfterExit = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(root, termux ? "termux-acceptance.json" : "phone-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(JSON.stringify(report, null, 2));
