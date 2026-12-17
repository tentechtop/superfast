import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519.js";
import { NativeWallet } from "./native-wallet.mjs";
import { WalletVault } from "./wallets.mjs";
import {
  parseSFAST,
  lamports,
  address,
  base58,
  decode58,
  TRANSFER_FORMAT,
  transferMessage,
  receiveURI,
  parseRecipient,
} from "../shared/native-wallet.mjs";

const key = (n) => base58(new Uint8Array(32).fill(n));
test("exact amounts, native Go wire and signature vectors, recipient checksum and network", async () => {
  for (const [input, want] of [
    ["0.000000001", "1"],
    ["1.234567891", "1234567891"],
    ["9007199.254740993", "9007199254740993"],
    ["18446744073.709551615", "18446744073709551615"],
  ])
    assert.equal(parseSFAST(input), want);
  for (const bad of [
    "0",
    "-1",
    "1e9",
    "0.0000000001",
    "1.",
    " 1",
    "01",
    "18446744073.709551616",
  ])
    assert.throws(() => parseSFAST(bad));
  for (const bad of [1, "-1", "01", "18446744073709551616"])
    assert.throws(() => lamports(bad));
  const vectors = JSON.parse(
    await readFile(
      new URL("../shared/native-wallet-vectors.json", import.meta.url),
      "utf8",
    ),
  );
  for (const v of vectors) {
    const intent = {
      format: TRANSFER_FORMAT,
      requestID: randomUUID(),
      chainID: "test-chain",
      chainIdentity: key(4),
      from: v.from,
      to: v.to,
      amountLamports: v.amountLamports,
      feeLamports: "5000",
      recentBlockhash: v.recentBlockhash,
      expiresAt: Date.now() + 60000,
    };
    const message = transferMessage(intent);
    assert.equal(Buffer.from(message).toString("hex"), v.messageHex);
    const signature = ed25519.sign(message, new Uint8Array(32).fill(1));
    assert.equal(Buffer.from(signature).toString("hex"), v.signatureHex);
    assert.equal(
      Buffer.concat([Buffer.from([1]), signature, message]).toString("base64"),
      v.wireBase64,
    );
    assert.throws(() => transferMessage({ ...intent, program: "arbitrary" }));
  }
  const network = { chainID: "test-chain", chainIdentity: key(4) },
    publicKey = key(5);
  const uri = receiveURI({
    ...network,
    publicKey,
    amountLamports: "9007199254740993",
  });
  assert.deepEqual(parseRecipient(uri, network), {
    to: publicKey,
    amountLamports: "9007199254740993",
  });
  assert.throws(
    () =>
      parseRecipient(
        uri.replace("9007199254740993", "9007199254740994"),
        network,
      ),
    /校验和/,
  );
  assert.throws(
    () => parseRecipient(uri, { ...network, chainIdentity: key(6) }),
    /其他网络/,
  );
  assert.throws(() => parseRecipient(uri + "&checksum=a", network), /字段/);
  assert.equal(parseRecipient("raw:" + publicKey, network).to, publicKey);
  assert.equal(address(publicKey), publicKey);
  assert.throws(() => decode58("1", 32));
});

async function fixture() {
  const root = await mkdtemp(
      resolve("../superfast-node/tmp/superfast-stage-native-wallet-test-"),
    ),
    vault = new WalletVault(root),
    password = "synthetic-native-wallet-password";
  const wallet = await vault.create({ name: "synthetic only", password });
  let sends = 0,
    signs = 0,
    queryState = "unknown",
    sendThrows = false,
    network = "test-chain",
    allowed = true,
    fee = "5000",
    lastSignature;
  const rpc = async (_n, method, p = []) => {
    if (method === "getNodeStatus")
      return { chain_id: network, chain_identity_hash: key(4) };
    if (method === "getNativeWalletState")
      return {
        address: p[0],
        exists: true,
        transferable: true,
        balance_lamports: "9007199254740993123",
        rent_reserve_lamports: "890880",
        spendable_lamports: "9007199254740102243",
      };
    if (method === "estimateNativeTransfer")
      return {
        allowed,
        fee_lamports: fee,
        reason: "rent or insufficient funds",
        source: {},
        recipient_minimum_lamports: "890880",
      };
    if (method === "getLatestBlockhash") return { blockhash: key(7) };
    if (method === "simulateTransaction")
      return { status: "confirmed", fee_lamports: fee };
    if (method === "sendTransaction") {
      sends++;
      lastSignature = base58(Buffer.from(p[0], "base64").subarray(1, 65));
      if (sendThrows) throw new Error("timeout");
      return lastSignature;
    }
    if (method === "getTransaction")
      return {
        signature: p[0],
        found: queryState !== "unknown",
        finalized: queryState === "finalized",
        status: queryState,
        fee_lamports: fee,
      };
    if (method === "getAddressTransactions")
      return { records: [], has_more: false };
    assert.fail(method);
  };
  const wallets = {
    read: (id) => vault.read(id),
    signNativeTransfer: (...a) => {
      signs++;
      return vault.signNativeTransfer(...a);
    },
  };
  const store = { nodes: [{ id: "node", rpc: "http://127.0.0.1:20000/" }] },
    service = new NativeWallet(root, store, wallets, { rpc });
  const input = {
    nodeID: "node",
    walletID: wallet.id,
    publicKey: wallet.publicKey,
    chainID: "test-chain",
    chainIdentity: key(4),
    recipient: "raw:" + key(8),
    amountLamports: "1",
  };
  return {
    root,
    vault,
    wallet,
    password,
    service,
    store,
    rpc,
    wallets,
    input,
    get sends() {
      return sends;
    },
    get signs() {
      return signs;
    },
    set network(v) {
      network = v;
    },
    set queryState(v) {
      queryState = v;
    },
    set fee(v) {
      fee = v;
    },
    set allowed(v) {
      allowed = v;
    },
    set sendThrows(v) {
      sendThrows = v;
    },
  };
}
test("wallet quotes, wrong password, cancellation, stale network, fee changes and expiry fail before broadcasting", async () => {
  const f = await fixture();
  const snap = await f.service.snapshot({
    nodeID: "node",
    publicKey: f.wallet.publicKey,
  });
  assert.equal(snap.balance_lamports, "9007199254740993123");
  const q = await f.service.quote(f.input);
  await assert.rejects(
    f.service.send({ quoteID: q.quoteID, password: "incorrect-password" }),
    /密码/,
  );
  assert.equal(f.sends, 0);
  f.fee = "5001";
  await assert.rejects(
    f.service.send({ quoteID: q.quoteID, password: f.password }),
    /手续费/,
  );
  f.fee = "5000";
  f.network = "changed";
  await assert.rejects(
    f.service.send({ quoteID: q.quoteID, password: f.password }),
    /网络/,
  );
  f.network = "test-chain";
  f.service.cancel(q.quoteID);
  await assert.rejects(
    f.service.send({ quoteID: q.quoteID, password: f.password }),
    /失效/,
  );
  const expired = await f.service.quote(f.input);
  f.service.now = () => Date.now() + 120001;
  await assert.rejects(
    f.service.send({ quoteID: expired.quoteID, password: f.password }),
    /过期/,
  );
  assert.equal(f.sends, 0);
  await f.service.close();
});
test("duplicate clicks, timeout, durable ID recovery and application reopen never re-sign or re-send", async () => {
  const f = await fixture();
  f.sendThrows = true;
  const q = await f.service.quote(f.input),
    input = { quoteID: q.quoteID, password: f.password };
  const first = f.service.send(input);
  await assert.rejects(f.service.send(input), /正在转账/);
  const result = await first;
  assert.equal(result.state, "unknown");
  assert.equal(f.sends, 1);
  await assert.rejects(f.service.send(input), /已提交/);
  await f.service.close();
  f.queryState = "finalized";
  const reopened = new NativeWallet(f.root, f.store, f.wallets, { rpc: f.rpc });
  const page = await reopened.history({
    nodeID: "node",
    publicKey: f.wallet.publicKey,
    chainID: f.input.chainID,
    chainIdentity: f.input.chainIdentity,
    cursor: "",
  });
  assert.equal(page.local[0].state, "finalized");
  assert.equal(f.sends, 1);
  assert.equal(f.signs, 1);
  const files = await readdir(reopened.directory);
  assert.equal(files.length, 1);
  const raw = await readFile(resolve(reopened.directory, files[0]), "utf8");
  assert(!raw.includes(f.password));
  assert(!raw.includes("signatureHex"));
  const other = await reopened.history({
    nodeID: "node",
    publicKey: key(9),
    chainID: f.input.chainID,
    chainIdentity: f.input.chainIdentity,
    cursor: "",
  });
  assert.equal(other.local.length, 0);
  await reopened.close();
});
test("external signatures are fixed to their stored intent and cannot authorize arbitrary or local-wallet signing", async () => {
  const f = await fixture();
  const secret = new Uint8Array(32).fill(10),
    publicKey = base58(ed25519.getPublicKey(secret));
  const q = await f.service.quote({ ...f.input, walletID: "", publicKey });
  await assert.rejects(
    f.service.submitExternal({
      quoteID: q.quoteID,
      signatureHex: "00".repeat(64),
    }),
    /签名校验/,
  );
  const hex = Buffer.from(
    ed25519.sign(transferMessage(q.intent), secret),
  ).toString("hex");
  f.queryState = "finalized";
  const result = await f.service.submitExternal({
    quoteID: q.quoteID,
    signatureHex: hex,
  });
  assert.equal(result.state, "finalized");
  assert.equal(f.signs, 0);
  assert.equal(f.sends, 1);
  await assert.rejects(
    f.service.submitExternal({ quoteID: q.quoteID, signatureHex: hex }),
    /已提交/,
  );
  await f.service.close();
  secret.fill(0);
});

test("canceling while vault unlock is in flight prevents subsequent broadcast", async () => {
  const f = await fixture();
  const original = f.wallets.signNativeTransfer;
  let release;
  let entered;
  const started = new Promise((r) => {
    entered = r;
  });
  f.wallets.signNativeTransfer = async (...args) => {
    entered();
    await new Promise((r) => {
      release = r;
    });
    return original(...args);
  };
  const q = await f.service.quote(f.input),
    pending = f.service.send({ quoteID: q.quoteID, password: f.password });
  await started;
  f.service.cancel(q.quoteID);
  release();
  await assert.rejects(pending, /取消/);
  assert.equal(f.sends, 0);
  await f.service.close();
});
