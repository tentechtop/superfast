import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ProfileStore } from "../../desktop/profiles.mjs";
import { WalletVault } from "../../desktop/wallets.mjs";
import { BootstrapNetworks } from "../../desktop/bootstrap.mjs";
import { NativeWallet } from "../../desktop/native-wallet.mjs";
import { Processes } from "../../server/processes.mjs";
import { createAdminServer } from "../../server/app.mjs";
import { walletRPC } from "../../server/wallet-rpc.mjs";
import { acceptRewards } from "../../tools/reward-acceptance.mjs";

export const adminRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export async function testEnvironment(root) {
  const stage = resolve(
    adminRoot,
    "../superfast-node/tmp",
    `superfast-stage-snap-extension-${Date.now()}-${randomUUID().slice(0, 8)}`,
  );
  await mkdir(stage);
  await writeFile(join(root, "chain-stage.txt"), stage);
  const appData = join(stage, "app-data"),
    ledger = join(stage, "ledgers");
  await mkdir(ledger);
  const version = JSON.parse(
    await readFile(join(adminRoot, "package.json"), "utf8"),
  ).version;
  const core = resolve(
    adminRoot,
    `release/${version}/windows-x64/win-unpacked/resources/runtime/superfast-node.exe`,
  );
  const store = new ProfileStore(appData, core);
  await store.load();
  await store.selectLedgerDirectory(ledger);
  const vault = new WalletVault(appData),
    password = randomBytes(24).toString("hex");
  const owner = await vault.create({
      name: "Synthetic extension-test funding owner",
      password,
    }),
    recipient = await vault.create({
      name: "Synthetic extension-test recipient",
      password,
    });
  const processes = new Processes({ managed: true }),
    bootstrap = new BootstrapNetworks(store, vault, processes);
  await bootstrap.load();
  const wallet = new NativeWallet(appData, store, vault);
  const report = {
    stage,
    appVersion: version,
    startedAt: new Date().toISOString(),
    coreSHA256: createHash("sha256")
      .update(await readFile(core))
      .digest("hex"),
    recipient: recipient.publicKey,
  };
  const admin = createAdminServer(store.nodes, { nativeWallet: wallet });
  const files = new Map([
    ["/snap.manifest.json", ["snap.manifest.json", "application/json"]],
    ["/dist/bundle.js", ["dist/bundle.js", "application/javascript"]],
    ["/images/icon.svg", ["images/icon.svg", "image/svg+xml"]],
  ]);
  const snapServer = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (
      req.headers.host !== "localhost:8080" ||
      req.method !== "GET" ||
      !files.has(req.url)
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    const [file, type] = files.get(req.url);
    const bytes = await readFile(
      resolve(adminRoot, "external-wallet/snap", file),
    );
    res.writeHead(200, { "Content-Type": type });
    res.end(bytes);
  });
  let adminStarted = false,
    snapStarted = false;
  const close = async () => {
    if (adminStarted) await admin.close();
    else await wallet.close();
    if (snapStarted) {
      snapServer.closeAllConnections();
      await new Promise((r) => snapServer.close(r));
    }
    await processes.close(store.nodes);
    const ports = [];
    for (const n of store.nodes) {
      const c = JSON.parse(await readFile(n.configPath, "utf8"));
      ports.push(c.rpc_port, c.listen_port);
    }
    for (const port of ports) {
      const server = portServer();
      await new Promise((res, rej) => {
        server.once("error", rej);
        server.listen(port, "127.0.0.1", res);
      });
      await new Promise((r) => server.close(r));
    }
    report.ports = ports;
    report.allOwnedNodesStoppedAndPortsReleased = true;
    report.finishedAt = new Date().toISOString();
    await writeFile(
      join(stage, "extension-chain.json"),
      JSON.stringify(report, null, 2),
    );
  };
  try {
    let network = await bootstrap.create({
      name: "Actual Flask extension isolated acceptance",
      walletID: owner.id,
    });
    const connection = bootstrap.connection(network.id, network.nodes[0].id);
    for (let i = 1; i < 4; i++) network = await bootstrap.join({ connection });
    for (const n of store.nodes)
      await bootstrap.control({
        id: network.id,
        nodeID: n.id,
        action: "start",
      });
    for (const n of store.nodes)
      network = await bootstrap.register({
        id: network.id,
        nodeID: n.id,
        password,
      });
    report.funding = await acceptRewards({
      store,
      wallets: vault,
      wallet: owner,
      password,
      rpc: walletRPC,
    });
    const node = store.nodes[0],
      state = await wallet.snapshot({
        nodeID: node.id,
        publicKey: owner.publicKey,
      });
    const networkInfo = {
      chainID: state.chainID,
      chainIdentity: state.chainIdentity,
    };
    report.network = networkInfo;
    await new Promise((res, rej) => {
      admin.server.once("error", rej);
      admin.server.listen(39765, "127.0.0.1", res);
    });
    adminStarted = true;
    await new Promise((res, rej) => {
      snapServer.once("error", rej);
      snapServer.listen(8080, "127.0.0.2", res);
    });
    snapStarted = true;
    return {
      stage,
      report,
      recipient,
      node,
      network: networkInfo,
      admin,
      store,
      wallet,
      close,
      async fund(publicKey) {
        const q = await wallet.quote({
          nodeID: node.id,
          walletID: owner.id,
          publicKey: owner.publicKey,
          ...networkInfo,
          recipient: "raw:" + publicKey,
          amountLamports: "3000000",
        });
        const result = await wallet.send({ quoteID: q.quoteID, password });
        await finalized(node, result.signature);
        report.externalFunding = {
          publicKey,
          signature: result.signature,
          amountLamports: "3000000",
        };
      },
      balance: async (publicKey) =>
        String((await walletRPC(node, "getBalance", [publicKey])).value),
      quote: async (publicKey, amount = "1") =>
        wallet.quote({
          nodeID: node.id,
          walletID: "",
          publicKey,
          ...networkInfo,
          recipient: "raw:" + recipient.publicKey,
          amountLamports: amount,
        }),
      finalize: (signature) => finalized(node, signature),
    };
  } catch (e) {
    await close();
    throw e;
  }
}
async function finalized(node, signature) {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    const d = await walletRPC(node, "getTransaction", [signature]);
    if (d.found && d.finalized) {
      assert(!d.error);
      return d;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Transaction did not finalize");
}
