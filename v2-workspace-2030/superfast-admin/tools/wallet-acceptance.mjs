// Real native wallets and the official Snap SES runtime on a new disposable chain.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { createServer } from "node:net";
import { ProfileStore } from "../desktop/profiles.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { BootstrapNetworks } from "../desktop/bootstrap.mjs";
import { NativeWallet } from "../desktop/native-wallet.mjs";
import { Processes } from "../server/processes.mjs";
import { walletRPC } from "../server/wallet-rpc.mjs";
import {
  receiveURI,
  concat,
  transferMessage,
  base58,
} from "../shared/native-wallet.mjs";
import { createAdminServer } from "../server/app.mjs";
import { acceptRewards } from "./reward-acceptance.mjs";
const execute = promisify(execFile),
  root = resolve(process.argv[2] || ""),
  core = resolve(process.argv[3] || "");
const nativeOnly=process.argv[4]==="--native-only";
assert(process.argv[4]===undefined||nativeOnly,"Unknown acceptance option");
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-wallet-"));
await mkdir(root);
const report = {
  complete: false,
  externalWalletTested:!nativeOnly,
  startedAt: new Date().toISOString(),
  stage: root,
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  transactions: [],
  checks: {},
  scope: nativeOnly
    ? "Fresh loopback validators and random native wallets; external Snap intentionally not executed. No graphical desktop, installation or public network acceptance."
    : "Fresh loopback validators, random local synthetic wallets, published BIP39 test mnemonic in official MetaMask SES runtime only. No browser extension, installation or public network acceptance.",
};
const appData = join(root, "wallet-app"),
  ledger = join(root, "ledgers");
await mkdir(ledger);
const store = new ProfileStore(appData, core);
await store.load();
await store.selectLedgerDirectory(ledger);
const vault = new WalletVault(appData),
  password = randomBytes(24).toString("hex");
const owner = await vault.create({ name: "Synthetic stake owner", password }),
  a = await vault.create({ name: "Synthetic sender", password }),
  b = await vault.create({ name: "Synthetic recipient", password });
const processes = new Processes({ managed: true }),
  bootstrap = new BootstrapNetworks(store, vault, processes);
await bootstrap.load();
let service = new NativeWallet(appData, store, vault);
let admin;
const snapRoot = resolve("external-wallet/snap"),
  jest = join(snapRoot, "node_modules/jest/bin/jest.js");
const runtime = async (env) => {
  const result = await execute(
    process.execPath,
    ["--experimental-vm-modules", jest, "--runInBand"],
    {
      cwd: snapRoot,
      windowsHide: true,
      timeout: 60000,
      maxBuffer: 4 << 20,
      env: { ...process.env, ...env },
    },
  );
  await writeFile(
    join(
      root,
      env.SUPERFAST_SNAP_ACCEPTANCE_JOB
        ? "snap-sign-runtime.log"
        : "snap-address-runtime.log",
    ),
    result.stdout + result.stderr,
  );
};
const pause = () => new Promise((r) => setTimeout(r, 200));
const final = async (node, signature) => {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const d = await walletRPC(node, "getTransaction", [signature]);
    if (d.found && d.finalized) {
      assert(!d.error);
      return d;
    }
    await pause();
  }
  throw new Error("Transaction did not finalize");
};
try {
  let network = await bootstrap.create({
    name: "Native wallet acceptance",
    walletID: owner.id,
  });
  const connection = bootstrap.connection(network.id, network.nodes[0].id);
  for (let i = 1; i < 4; i++) network = await bootstrap.join({ connection });
  for (const node of store.nodes)
    await bootstrap.control({
      id: network.id,
      nodeID: node.id,
      action: "start",
    });
  for (const node of store.nodes)
    network = await bootstrap.register({
      id: network.id,
      nodeID: node.id,
      password,
    });
  const node = store.nodes[0],
    snap = await service.snapshot({ nodeID: node.id, publicKey: a.publicKey });
  report.chainID = snap.chainID;
  report.chainIdentity = snap.chainIdentity;
  report.funding = await acceptRewards({
    store,
    wallets: vault,
    wallet: owner,
    password,
    rpc: walletRPC,
  });
  const base = {
    nodeID: node.id,
    chainID: snap.chainID,
    chainIdentity: snap.chainIdentity,
  };
  // Isolate the transfer sender from ongoing stake issuance. Rewards are not
  // mistaken for a negative transfer debit in a live balance delta.
  const fundingQuote = await service.quote({
    ...base,
    walletID: owner.id,
    publicKey: owner.publicKey,
    recipient: "raw:" + a.publicKey,
    amountLamports: "10000000",
  });
  const fundingResult = await service.send({
    quoteID: fundingQuote.quoteID,
    password,
  });
  await final(node, fundingResult.signature);
  assert.equal(
    String((await walletRPC(node, "getBalance", [a.publicKey])).value),
    "10000000",
  );
  report.fundingToSpender = {
    signature: fundingResult.signature,
    amountLamports: "10000000",
    recipient: a.publicKey,
  };
  const quote = (wallet, to, amount) =>
    service.quote({
      ...base,
      walletID: wallet.id,
      publicKey: wallet.publicKey,
      recipient: to,
      amountLamports: amount,
    });
  const missing = await service.snapshot({
    nodeID: node.id,
    publicKey: b.publicKey,
  });
  assert.equal(missing.exists, false);
  assert.equal(missing.balance_lamports, "0");
  await assert.rejects(quote(a, "raw:" + b.publicKey, "1"), /不可用/);
  await assert.rejects(
    quote(a, "raw:" + b.publicKey, "18446744073709551615"),
    /不可用/,
  );
  const send = async (wallet, to, amount) => {
    const q = await quote(wallet, to, amount),
      before = BigInt(
        String((await walletRPC(node, "getBalance", [wallet.publicKey])).value),
      );
    const result = await service.send({ quoteID: q.quoteID, password }),
      d = await final(node, result.signature);
    assert.equal(String(d.fee_lamports), q.intent.feeLamports);
    const after = BigInt(
      String((await walletRPC(node, "getBalance", [wallet.publicKey])).value),
    );
    assert.equal(before - after, BigInt(amount) + BigInt(q.intent.feeLamports));
    await assert.rejects(
      service.send({ quoteID: q.quoteID, password }),
      /已提交/,
    );
    report.transactions.push({
      signature: result.signature,
      from: wallet.publicKey,
      to: q.intent.to,
      amountLamports: amount,
      feeLamports: String(d.fee_lamports),
      slot: String(d.slot),
      blockhash: d.blockhash,
      finalized: true,
    });
    return q;
  };
  const uri = receiveURI({
    ...base,
    publicKey: b.publicKey,
    amountLamports: "3000000",
  });
  await send(a, uri, "3000000");
  assert.equal(
    String((await walletRPC(node, "getBalance", [b.publicKey])).value),
    "3000000",
  );
  await send(a, "raw:" + b.publicKey, "1");
  await send(b, "raw:" + a.publicKey, "1234567");
  // More than one RPC page, preserving small-amount transfers to a rent-exempt recipient.
  for (let i = 0; i < 19; i++) await send(a, "raw:" + b.publicKey, "1");
  const first = await service.history({
    ...base,
    publicKey: a.publicKey,
    cursor: "",
  });
  assert(first.hasMore);
  const second = await service.history({
    ...base,
    publicKey: a.publicKey,
    cursor: first.nextCursor,
  });
  assert(second.records.length > 0);
  assert(
    !first.records.some((x) =>
      second.records.some((y) => x.signature === y.signature),
    ),
  );
  report.checks.realHistoryPagination = true;
  const receive = await service.receive({
    ...base,
    publicKey: b.publicKey,
    amountLamports: "1",
  });
  assert(receive.qrDataURL.startsWith("data:image/png;base64,"));
  report.checks.publicReceiveQR = true;
  const invalid = await quote(a, "raw:" + b.publicKey, "1");
  await assert.rejects(
    service.send({
      quoteID: invalid.quoteID,
      password: "incorrect-synthetic-password",
    }),
    /密码/,
  );
  service.cancel(invalid.quoteID);
  const alteredQuote = await quote(a, "raw:" + b.publicKey, "1");
  const signed = await vault.signNativeTransfer(
      a.id,
      password,
      alteredQuote.intent,
    ),
    bad = Buffer.from(
      concat(
        new Uint8Array([1]),
        Buffer.from(signed.signatureHex, "hex"),
        transferMessage(alteredQuote.intent),
      ),
    );
  bad[1] ^= 1;
  await assert.rejects(
    walletRPC(node, "sendTransaction", [bad.toString("base64")]),
  );
  service.cancel(alteredQuote.quoteID);
  report.checks.coreRejectsTamperedSignature = true;
  if(!nativeOnly) {
  await runtime({
    SUPERFAST_SNAP_PUBLIC_OUTPUT: join(root, "snap-public.json"),
  });
  const external = JSON.parse(
    await readFile(join(root, "snap-public.json"), "utf8"),
  );
  await send(a, "raw:" + external.publicKey, "2000000");
  const externalQuote = await service.quote({
    ...base,
    walletID: "",
    publicKey: external.publicKey,
    recipient: "raw:" + b.publicKey,
    amountLamports: "1",
  });
  const job = join(root, "public-snap-job.json");
  await writeFile(job, JSON.stringify(externalQuote.intent));
  await runtime({ SUPERFAST_SNAP_ACCEPTANCE_JOB: job });
  const externalSigned = JSON.parse(
    await readFile(job + ".signed.json", "utf8"),
  );
  // Exercise the authenticated DApp HTTP path as well as the native service.
  admin = createAdminServer(store.nodes, { nativeWallet: service });
  await new Promise((r) => admin.server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + admin.server.address().port;
  const post = async (path, input, token = admin.token) =>
    fetch(origin + "/api/wallet/" + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Origin: origin,
      },
      body: JSON.stringify(input),
    });
  assert.equal(
    (
      await post(
        "submit",
        { quoteID: externalQuote.quoteID, ...externalSigned },
        "wrong",
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await post("quote", {
        ...base,
        walletID: a.id,
        publicKey: a.publicKey,
        recipient: b.address,
        amountLamports: "1",
      })
    ).status,
    400,
  );
  const submitted = await post("submit", {
    quoteID: externalQuote.quoteID,
    ...externalSigned,
  });
  assert.equal(submitted.status, 200);
  const result = await submitted.json();
  const detail = await final(node, result.signature);
  assert.equal(detail.sender, external.publicKey);
  assert.equal(String(detail.fee_lamports), externalQuote.intent.feeLamports);
  const pubWire = Buffer.from(
    concat(
      new Uint8Array([1]),
      Buffer.from(externalSigned.signatureHex, "hex"),
      transferMessage(externalQuote.intent),
    ),
  ).toString("base64");
  const replay = await walletRPC(node, "sendTransaction", [pubWire]).catch(
    () => null,
  );
  if (replay) assert.equal(replay, result.signature);
  assert.equal(
    (await final(node, result.signature)).blockhash,
    detail.blockhash,
  );
  report.external = {
    runtime: "@metamask/snaps-jest 10.2.2 / official SES",
    publicKey: external.publicKey,
    signature: result.signature,
    amountLamports: "1",
    feeLamports: String(detail.fee_lamports),
    blockhash: detail.blockhash,
    finalized: true,
    browserExtensionTested: false,
  };
  report.checks.authenticatedExternalSubmissionAndNoHttpLocalSigning = true;
  await admin.close();
  admin = undefined;
  } else {await service.close();}
  service = new NativeWallet(appData, store, vault);
  const reopened = await service.history({
    ...base,
    publicKey: a.publicKey,
    cursor: "",
  });
  assert(reopened.local.every((e) => e.state === "finalized"));
  report.checks.reopenRecoversIDsWithoutResending = true;
  const configs = await Promise.all(
    store.nodes.map((n) => readFile(n.configPath, "utf8")),
  );
  for (const n of store.nodes) await processes.stop(n);
  for (const n of store.nodes) await processes.start(n);
  for (const n of store.nodes) {
    for (const item of [report.transactions[0], report.external].filter(Boolean)) {
      const d = await final(n, item.signature);
      assert.equal(d.blockhash, item.blockhash);
    }
  }
  assert.deepEqual(
    await Promise.all(store.nodes.map((n) => readFile(n.configPath, "utf8"))),
    configs,
  );
  report.checks.allValidatorsReopenSameLedgerAndReceipts = true;
  report.complete = true;
} finally {
  await admin?.close();
  await service.close();
  await processes.close(store.nodes);
  report.ports = [];
  for (const n of store.nodes) {
    const c = JSON.parse(await readFile(n.configPath, "utf8"));
    report.ports.push(c.rpc_port, c.listen_port);
  }
  for (const port of report.ports) {
    const server = createServer();
    await new Promise((res, rej) => {
      server.once("error", rej);
      server.listen(port, "127.0.0.1", res);
    });
    await new Promise((res) => server.close(res));
  }
  report.checks.allOwnedProcessesStoppedAndPortsReleased = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(root, "wallet-acceptance.json"),
    JSON.stringify(report, null, 2),
  );
}
console.log(JSON.stringify(report, null, 2));
