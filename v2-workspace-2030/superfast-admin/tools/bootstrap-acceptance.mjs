import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:net";
import { parse } from "lossless-json";
import { ProfileStore } from "../desktop/profiles.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { BootstrapNetworks } from "../desktop/bootstrap.mjs";
import { Processes } from "../server/processes.mjs";
import { acceptRewards } from "./reward-acceptance.mjs";
const root = resolve(process.argv[2] || ""),
  core = resolve(process.argv[3] || "");
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
await mkdir(root);
const appData = join(root, "面板配置 带空格"),
  ledger = join(root, "自选账本 带空格");
await mkdir(ledger);
let store = new ProfileStore(appData, core);
await store.load();
await store.selectLedgerDirectory(ledger);
const wallets = new WalletVault(appData),
  password = randomBytes(24).toString("base64"),
  draft = await wallets.prepareMnemonic({
    name: "Synthetic shared creator",
    password,
    wordCount: 24,
  });
const wallet = await wallets.confirmMnemonic({
  draftID: draft.draftID,
  answers: draft.challenge.map((i) => draft.mnemonic.split(" ")[i]),
});
const processes = new Processes({ managed: true });
let manager = new BootstrapNetworks(store, wallets, processes);
await manager.load();
const report = {
  complete: false,
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  checks: {},
  scope:
    "Fresh local loopback nodes. One shared synthetic mnemonic wallet; no original treasury signing, installed application or public deployment.",
};
const pathKey =
    Object.keys(process.env).find((k) => k.toLowerCase() === "path") || "PATH",
  oldPath = process.env[pathKey];
if (process.platform === "win32")
  process.env[pathKey] =
    `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`;
const query = async (node, method, params = []) => {
  const response = await fetch(node.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(2000),
  });
  const v = parse(await response.text());
  if (v.error)
    throw new Error(
      [v.error.message, typeof v.error.data === "string" ? v.error.data : ""]
        .filter(Boolean)
        .join(": "),
    );
  return v.result;
};
let network;
try {
  network = await manager.create({ name: "逐个引导验收", walletID: wallet.id });
  assert.equal(network.nodes.length, 1);
  assert.equal(store.nodes.length, 1);
  const first = manager.get(network.id).nodes[0];
  // Preserve exact extension number spelling, whitespace and duplicate metadata
  // keys; formal configuration keys are still decoded strictly by the core.
  const extension =
    '{"quoted": 900719925474099312345, "escaped": "a\\u0062", "nested": { "x" : 1 }}';
  const raw = await readFile(first.profile.configPath, "utf8");
  await writeFile(
    first.profile.configPath,
    raw.trimEnd().slice(0, -1) +
      ',"extensions":{"acceptance": ' +
      extension +
      "}}\n",
  );
  const connection = manager.connection(network.id, first.id);
  assert(
    !/"(?:peer_seed|validator_seed|consensus_seed|staker_seed|private_key)"/.test(
      connection,
    ),
  );
  for (let i = 1; i < 4; i++) {
    const nodeLedger = join(root, `节点 ${i + 1} 独立账本`);
    await mkdir(nodeLedger);
    await store.selectLedgerDirectory(nodeLedger);
    network = await manager.join({ connection });
    assert.equal(network.nodes.length, i + 1);
    assert.equal(store.nodes.length, i + 1);
    assert(store.nodes.at(-1).configPath.startsWith(nodeLedger));
  }
  report.checks.createdExactlyOneIdentityPerClickAndPublicConnectionJoinsSameNetwork = true;
  assert.equal(
    new Set(
      manager
        .get(network.id)
        .nodes.map((n) => dirname(dirname(dirname(n.profile.configPath)))),
    ).size,
    4,
  );
  report.checks.eachNodeUsesItsOwnSelectedLedgerDirectoryWithoutMovingEarlierNodes = true;
  for (const n of store.nodes)
    await manager.control({ id: network.id, nodeID: n.id, action: "start" });
  let connected = false;
  for (let i = 0; i < 50; i++) {
    const topology = await Promise.all(
      store.nodes.map((n) => query(n, "getPeerNetwork")),
    );
    if (topology.every((view) => view.peers.some((p) => p.connected))) {
      connected = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  assert(connected, "ordinary nodes must really connect before genesis");
  report.checks.ordinaryNodesHaveAuthenticatedP2PConnectionsBeforeStaking = true;
  const before = manager.get(network.id).nodes.map((n) => n.profile.configPath);
  const hashes = await Promise.all(
    before.map(async (p) =>
      createHash("sha256")
        .update(await readFile(p))
        .digest("hex"),
    ),
  );
  await assert.rejects(
    manager.register({
      id: network.id,
      nodeID: first.id,
      password: "wrong-synthetic-password",
    }),
    /密码/,
  );
  assert.equal(manager.list()[0].registered, 0);
  assert.deepEqual(
    await Promise.all(
      before.map(async (p) =>
        createHash("sha256")
          .update(await readFile(p))
          .digest("hex"),
      ),
    ),
    hashes,
  );
  report.checks.wrongPasswordChangesNoNodeConfigAndCreatesNoRegistration = true;
  const unsigned = await manager.core({
    action: "registration",
    configPath: first.profile.configPath,
  });
  const signed = await wallets.signBootstrapRegistration(
    wallet.id,
    password,
    unsigned,
  );
  const badSignature = {
    ...signed,
    staker_signature:
      (signed.staker_signature[0] === "1" ? "2" : "1") +
      signed.staker_signature.slice(1),
  };
  await assert.rejects(
    manager.rpc(first.profile, "bootstrapRegisterValidator", [badSignature]),
  );
  assert.equal(
    Number((await query(first.profile, "getBootstrapStatus")).validator_count),
    0,
  );
  report.checks.invalidWalletSignatureRejectedByRunningCore = true;
  for (let i = 0; i < 4; i++) {
    const n = manager.get(network.id).nodes[i];
    const register = () =>
      manager.register({
        id: network.id,
        nodeID: n.id,
        password,
      });
    if (i === 3) {
      const execute = manager.core.bind(manager);
      let finalized = 0;
      manager.core = async (request) => {
        if (request.action === "finalize" && finalized++ === 2)
          throw new Error("synthetic activation interruption");
        return execute(request);
      };
      await assert.rejects(register(), /synthetic activation interruption/);
      assert.equal(manager.get(network.id).state, "activating");
      const partial = await Promise.all(
        manager
          .get(network.id)
          .nodes.map(async (n) =>
            parse(await readFile(n.profile.configPath, "utf8")),
          ),
      );
      assert.equal(partial.filter((c) => c.validator_enabled).length, 2);
      store = new ProfileStore(appData, core);
      await store.load();
      manager = new BootstrapNetworks(store, wallets, processes);
      await manager.load();
      network = await manager.resume(network.id);
      report.checks.partialActivationAfterTwoConfigWritesResumesFromDisk = true;
    } else network = await register();
    assert.equal(network.registered, i + 1);
    if (i === 0) {
      const registration = manager.get(network.id).nodes[0].registration;
      const duplicate = await manager.rpc(
        first.profile,
        "bootstrapRegisterValidator",
        [registration],
      );
      assert.equal(Number(duplicate.validator_count), 1);
      assert.equal(duplicate.accepted, true);
      report.checks.exactDuplicateIsIdempotentAndDoesNotIncreaseCommittee = true;
    }
    if (i < 3) {
      assert.equal(network.state, "awaiting");
      for (const node of store.nodes) {
        await assert.rejects(access(join(node.dataDirectory, "CURRENT")));
      }
      const status = await query(store.nodes[0], "getBootstrapStatus");
      assert.equal(Number(status.validator_count), i + 1);
      assert.equal(status.ready, false);
    }
    if (i === 1) {
      manager = new BootstrapNetworks(store, wallets, processes);
      await manager.load();
      assert.equal(manager.list()[0].registered, 2);
    }
  }
  assert.equal(network.state, "ready");
  assert(network.nodes.every((n) => n.running));
  report.checks.firstThreeSignedStakesCannotOpenLedgerOrProduceBlocks = true;
  report.checks.registrationSurvivesManagerRestart = true;
  report.checks.fourthVerifiedStakeAutomaticallyStartsFourValidators = true;
  const record = manager.get(network.id),
    cfgs = await Promise.all(
      store.nodes.map(async (n) => parse(await readFile(n.configPath, "utf8"))),
    );
  assert.equal(new Set(cfgs.map((c) => c.peer_seed)).size, 4);
  assert.equal(new Set(cfgs.map((c) => c.validator_seed)).size, 4);
  assert.equal(new Set(cfgs.map((c) => c.consensus_seed)).size, 4);
  for (const c of cfgs) {
    assert.equal(c.staker_address, wallet.publicKey);
    assert.equal(c.staker_seed, "");
    assert(
      c.genesis.initial_validators.every(
        (v) => v.staker_address === wallet.publicKey,
      ),
    );
    assert.equal(
      String(c.genesis.initial_supply_lamports),
      "10000000000000000000",
    );
    assert.equal(
      c.genesis.treasury_address,
      "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP",
    );
  }
  assert(
    (await readFile(first.profile.configPath, "utf8")).includes(extension),
  );
  report.checks.sharedWalletFourSeparateStakeAccountsAndIndependentConsensusKeys = true;
  report.checks.extensionBytesTreasuryAndEconomicPolicyPreserved = true;
  const statuses = await Promise.all(
    store.nodes.map((n) => query(n, "getNodeStatus")),
  );
  assert(
    statuses.every(
      (s) => s.chain_identity_hash === record.manifest.chain_identity_hash,
    ),
  );
  report.chainID = network.chainID;
  report.chainIdentity = network.chainIdentity;
  const health = await Promise.all(
    store.nodes.map((n) => query(n, "getHealth")),
  );
  const height = Math.min(...health.map((v) => Number(v.finalized_height)));
  assert(height > 0);
  report.finalizedHeight = height;
  const minimum = statuses.reduce((a, b) =>
    Number(a.finalized_height) < Number(b.finalized_height) ? a : b,
  );
  const blocks = await Promise.all(
    store.nodes.map((n) =>
      query(n, "getBlock", [Number(minimum.finalized_slot)]),
    ),
  );
  assert(blocks.every((b) => b.blockhash && b.state_root));
  assert.equal(new Set(blocks.map((b) => b.blockhash)).size, 1);
  assert.equal(new Set(blocks.map((b) => b.state_root)).size, 1);
  assert.equal(blocks[0].blockhash, minimum.finalized_hash);
  report.commonBlock = blocks[0].blockhash;
  report.commonStateRoot = blocks[0].state_root;
  report.checks.fourValidatorsFinalizeIdenticalBlockAndStateRoot = true;
  report.rewardClaim = await acceptRewards({
    store,
    wallets,
    wallet,
    password,
    rpc: query,
  });
  report.checks.realOwnerSignedRewardClaimFinalizedWithoutSpendingPrincipal = true;
  const manifestPath = join(root, "public-network.json");
  await writeFile(manifestPath, await manager.manifest(network.id));
  await store.import(manifestPath);
  const follower = store.nodes.at(-1);
  await processes.start(follower);
  let joined = false;
  for (let i = 0; i < 100; i++) {
    try {
      const h = await query(follower, "getHealth");
      if (Number(h.finalized_height) >= height) {
        joined = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  assert(joined);
  const followerBlock = await query(follower, "getBlock", [
    Number(minimum.finalized_slot),
  ]);
  assert.equal(followerBlock.blockhash, report.commonBlock);
  assert.equal(followerBlock.state_root, report.commonStateRoot);
  report.checks.exportedManifestJoinsFifthOrdinaryFullNode = true;
  await processes.stop(follower);
  const stable = await Promise.all(
    record.nodes.map(async (n) =>
      createHash("sha256")
        .update(await readFile(n.profile.configPath))
        .digest("hex"),
    ),
  );
  for (const n of manager.profiles(record)) await processes.stop(n);
  record.state = "activating";
  await manager.save();
  manager = new BootstrapNetworks(store, wallets, processes);
  await manager.load();
  await manager.resume(record.id);
  const afterRestart = await Promise.all(
    store.nodes
      .filter((n) => n.id !== follower.id)
      .map((n) => query(n, "getNodeStatus")),
  );
  assert(afterRestart.every((s) => Number(s.finalized_height) >= height));
  for (const n of manager.profiles(record)) {
    const reopened = await query(n, "getBlock", [
      Number(minimum.finalized_slot),
    ]);
    assert.equal(reopened.blockhash, report.commonBlock);
    assert.equal(reopened.state_root, report.commonStateRoot);
  }
  assert.deepEqual(
    await Promise.all(
      record.nodes.map(async (n) =>
        createHash("sha256")
          .update(await readFile(n.profile.configPath))
          .digest("hex"),
      ),
    ),
    stable,
  );
  report.checks.restartUsesSameIdentityAndLedger = true;
  for (const n of manager.profiles(record)) {
    const claim = await query(n, "getTransaction", [
      report.rewardClaim.signature,
    ]);
    assert(claim.found && claim.finalized && !claim.error);
    assert.equal(claim.blockhash, report.rewardClaim.blockhash);
  }
  report.checks.rewardClaimReceiptSurvivesAllValidatorReopens = true;
  report.checks.interruptedActivationResumesWithoutReplacingExistingGenesis = true;
  report.ports = [
    ...record.nodes.flatMap((n) => [n.rpcPort, n.p2pPort]),
    Number(new URL(follower.rpc).port),
    Number(parse(await readFile(follower.configPath, "utf8")).listen_port),
  ];
  report.complete = true;
} finally {
  await processes.close(store.nodes);
  process.env[pathKey] = oldPath;
  report.ports = [
    ...new Set(
      (
        await Promise.all(
          store.nodes.map(async (n) => {
            const config = parse(await readFile(n.configPath, "utf8"));
            return [Number(config.rpc_port), Number(config.listen_port)];
          }),
        )
      ).flat(),
    ),
  ];
  for (const p of report.ports) {
    const server = createServer();
    await new Promise((res, rej) => {
      server.once("error", rej);
      server.listen(p, "127.0.0.1", res);
    });
    await new Promise((res) => server.close(res));
  }
  report.checks.allOwnedProcessesStoppedAndLoopbackPortsReleased = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(root, "acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(JSON.stringify(report, null, 2));
