import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPublicKey, verify, randomBytes } from "node:crypto";
import { GenesisNetworks } from "./genesis.mjs";
import { WalletVault } from "./wallets.mjs";
import { ProfileStore } from "./profiles.mjs";

test("network signing is domain-bound and never exposes a wallet seed", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-genesis-sign-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const wallets = new WalletVault(root);
  const wallet = await wallets.create({
    name: "Synthetic network owner",
    password: "isolated-test-password-29",
  });
  const requests = Array.from({ length: 4 }, (_, i) => ({
    version: 1,
    owner_public_key: wallet.publicKey,
    node_peer_id: wallet.publicKey,
    chain_identity_hash: wallet.publicKey,
    nonce: randomBytes(32).toString("hex"),
    signature_base64: "",
  }));
  await assert.rejects(
    wallets.signNodeOwnership(wallet.id, "wrong-password-29", requests),
    /密码/,
  );
  const proofs = await wallets.signNodeOwnership(
    wallet.id,
    "isolated-test-password-29",
    requests,
  );
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of wallet.publicKey) n = n * 58n + BigInt(alphabet.indexOf(c));
  const raw = Buffer.from(n.toString(16).padStart(64, "0"), "hex");
  const key = createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]),
    format: "der",
    type: "spki",
  });
  for (const p of proofs) {
    const message = Buffer.from(
      `superfast.node.deployment.owner.v1\nversion=1\nowner_public_key=${p.owner_public_key}\nnode_peer_id=${p.node_peer_id}\nchain_identity_hash=${p.chain_identity_hash}\nnonce=${p.nonce}\n`,
    );
    assert(
      verify(null, message, key, Buffer.from(p.signature_base64, "base64")),
    );
    assert(
      !verify(
        null,
        Buffer.from("a transaction"),
        key,
        Buffer.from(p.signature_base64, "base64"),
      ),
    );
    assert.deepEqual(Object.keys(p).sort(), Object.keys(requests[0]).sort());
  }
  requests[0].nonce += "\nforged=true";
  await assert.rejects(
    wallets.signNodeOwnership(wallet.id, "isolated-test-password-29", requests),
    /请求/,
  );
});

test("network preparation rejects missing disks, arbitrary request paths and overlapping operations", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-genesis-guard-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ProfileStore(root, join(root, "never-run.exe"));
  await store.load();
  const manager = new GenesisNetworks(
    store,
    {},
    { status: () => ({ owned: false }) },
  );
  await manager.load();
  assert.deepEqual(manager.list(), []);
  await assert.rejects(
    manager.prepare({
      name: "New",
      walletID: "unused",
      directory: "C:\\arbitrary",
    }),
    /字段/,
  );
  await assert.rejects(
    manager.prepare({ name: "New", walletID: "unused" }),
    /选择账本/,
  );
  store.pending = true;
  await assert.rejects(
    manager.prepare({ name: "New", walletID: "unused" }),
    /稍候/,
  );
  store.pending = false;
  store.ledgerDirectory = join(root, "missing-drive");
  await assert.rejects(manager.prepare({ name: "New", walletID: "unused" }));
  assert.deepEqual(store.nodes, []);
  await assert.rejects(readFile(join(root, "nodes.json")), { code: "ENOENT" });
  await assert.rejects(manager.control("absent", "start"), /未知/);
  await assert.rejects(manager.control("absent", "execute"), /无效/);
  await writeFile(
    join(root, "networks.json"),
    '[{"id":"bad","state":"ready"}]',
  );
  await assert.rejects(manager.load(), /损坏/);
});

test("failed group start stops only the newly owned children and permits retry", async () => {
  const nodes = Array.from({ length: 4 }, (_, i) => ({
    id: `group-${i}`,
    configPath: `test-${i}`,
  }));
  const owned = new Set([nodes[0].id]);
  const stopped = [];
  const manager = new GenesisNetworks(
    { pending: false, nodes },
    {},
    {
      status: (n) => ({ owned: owned.has(n.id) }),
      start: async (n) => {
        if (n.id === nodes[2].id) throw new Error("occupied port");
        owned.add(n.id);
      },
      stop: async (n) => {
        stopped.push(n.id);
        owned.delete(n.id);
      },
    },
  );
  manager.records = [{ id: "group", state: "ready", draft: {} }];
  manager.profiles = () => nodes;
  await assert.rejects(manager.control("group", "start"), /occupied/);
  assert.deepEqual(stopped, [nodes[1].id]);
  assert.deepEqual([...owned], [nodes[0].id]);
  assert.equal(manager.store.pending, false);
});
