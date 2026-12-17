import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { getBytes } from "ethers";
import { CosmosNode } from "../desktop/cosmos/node.mjs";
import { allocatePorts } from "../desktop/cosmos/setup.mjs";
import { CosmosWallets } from "../desktop/cosmos/wallets.mjs";
import { genesisValidatorPacket, signLocalGenesisValidator, signedGenesisValidator } from "../desktop/cosmos/genesis-signing.mjs";

const stage = await mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-genesis-signing-"));
const data = join(stage, "panel"); await mkdir(data);
const wallets = new CosmosWallets(data), password = randomBytes(24).toString("hex");
const executable = resolve("../super-fast-cosmos/bin/superfastd.exe");
const chainId = `superfast-local-${Date.now()}`, reserved = new Set(), nodes = [];
const report = { stage, chainId, result: "RUNNING" };
async function cli(home, args) {
  return new Promise((yes, no) => {
    const child = spawn(executable, [...args, "--home", home], { windowsHide: true, shell: false, stdio: "pipe" });
    let output = "", errors = "";
    child.stdout.on("data", (d) => { output += d; });
    child.stderr.on("data", (d) => { errors += d; });
    child.stdin.end();
    child.once("error", no);
    child.once("close", (code) => code ? no(Error(`CLI ${args[0]} failed: ${errors.slice(-2000)}`)) : yes(output.trim()));
  });
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
console.log("Genesis-signing stage:", stage);
try {
  for (let i = 0; i < 4; i++) {
    const draft = await wallets.begin({ name: `隔离验证者 ${i + 1}`, count: 12, password });
    await wallets.confirm({ token: draft.token, answers: draft.indices.map((n) => draft.words[n]) }); draft.words = [];
    const home = join(stage, `node-${i + 1}`), ports = await allocatePorts(reserved);
    await cli(home, ["init", `validator-${i + 1}`, "--chain-id", chainId, "--fixed-economy"]);
    const peerId = await cli(home, ["comet", "show-node-id"]);
    const consensus = JSON.parse(await cli(home, ["comet", "show-validator"]));
    nodes.push({ id: `fixture-${i}`, home, ports, peerId, consensus, chainId, controller: new CosmosNode(executable) });
  }
  const stake = "100000000000000000000000";
  for (const owner of wallets.status().wallets)
    await cli(nodes[0].home, ["genesis", "fund-validator", owner.address, stake]);
  const genesisPath = join(nodes[0].home, "config/genesis.json");
  const plan = {
    format: "superfast-genesis-plan/v1", chainId, genesis: await readFile(genesisPath, "utf8"),
    governance: { status: "not initialized; original authority signature required" },
    validators: nodes.map((n, i) => {
      const w = wallets.status().wallets[i];
      return { owner: w.address, publicKey: Buffer.from(getBytes(w.publicKey)).toString("base64"),
        consensusKey: n.consensus.key, peerId: n.peerId, p2pPort: n.ports.p2p, moniker: `validator-${i + 1}`, stake };
    }),
  };
  await mkdir(join(nodes[0].home, "config/gentx"));
  for (let i = 0; i < nodes.length; i++) {
    let packet;
    if (i < 3) packet = await signLocalGenesisValidator({ wallets, plan, index: i, password });
    else {
      // Simulate a separate external signer. No real external wallet is used.
      packet = genesisValidatorPacket(plan, i);
      packet.signature = Buffer.from(wallets.signGovernance(packet.owner, Buffer.from(packet.signDoc, "base64"))).toString("base64");
    }
    const raw = signedGenesisValidator(plan, i, packet);
    const json = await cli(nodes[0].home, ["tx", "decode", Buffer.from(raw).toString("base64")]);
    await writeFile(join(nodes[0].home, "config/gentx", `gentx-fixture-${i}.json`), json, { flag: "wx" });
  }
  await cli(nodes[0].home, ["genesis", "collect-gentxs"]);
  await cli(nodes[0].home, ["genesis", "validate-genesis"]);
  for (const node of nodes.slice(1)) await copyFile(genesisPath, join(node.home, "config/genesis.json"));
  for (const node of nodes) {
    const configPath = join(node.home, "config/config.toml");
    const peers = nodes.filter((other) => other !== node).map((other) => `${other.peerId}@127.0.0.1:${other.ports.p2p}`).join(",");
    const config = await readFile(configPath, "utf8");
    assert.match(config, /^persistent_peers = .*$/m);
    await writeFile(configPath, config.replace(/^persistent_peers = .*$/m, `persistent_peers = "${peers}"`));
    await node.controller.start(node.home, node.ports);
  }
  const end = Date.now() + 90000;
  let allReady = false;
  while (Date.now() < end) {
    const states = await Promise.all(nodes.map((node) => node.controller.status(node)));
    if (states.every((s) => s.chain === chainId && BigInt(s.height || "0") >= 2n)) { allReady = true; break; }
    if (states.some((s) => s.error)) throw new Error(states.map((s) => s.error || "").join("; "));
    await delay(500);
  }
  assert.ok(allReady, "independently signed validator genesis must reach blocks");
  report.result = "PASS";
  report.localWalletSignatures = 3;
  report.simulatedExternalSignatures = 1;
  report.realExternalWalletTested = false;
} catch (e) {
  report.result = "FAIL"; report.error = e.message; throw e;
} finally {
  wallets.lock();
  await Promise.all(nodes.filter((n) => n.controller.owned).map((n) => n.controller.stop()));
  for (const port of nodes.flatMap((n) => Object.values(n.ports))) {
    const s = createServer(); await new Promise((yes, no) => s.once("error", no).listen(port, "127.0.0.1", yes));
    await new Promise((yes) => s.close(yes));
  }
  report.portsReleased = nodes.length * 4;
  await writeFile(join(stage, "verification.json"), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report));
