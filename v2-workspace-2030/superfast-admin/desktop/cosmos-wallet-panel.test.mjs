import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
const html = await readFile(
    new URL("./cosmos/index.html", import.meta.url),
    "utf8",
  ),
  source = await readFile(
    new URL("./cosmos/wallet-panel.mjs", import.meta.url),
    "utf8",
  );
const flush = () => new Promise((r) => setImmediate(r));
const wallet = {
  id: "one",
  name: "<img src=x onerror=alert(1)>",
  address: "superfast1fixture",
  ethereum: "0x1234",
};
const open = {
  initialized: true,
  locked: false,
  wallets: [wallet],
  activeId: "one",
};
async function panel(t, initial = { initialized: false, locked: true }) {
  const dom = new JSDOM(html, { runScripts: "outside-only" }),
    w = dom.window;
  t.after(() => w.close());
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  let locked, record;
  const calls = [];
  const api = {
    authStatus: async () => structuredClone(initial),
    onLocked: (fn) => (locked = fn),
    authCancel: async () => {},
    authBegin: async (v) => {
      calls.push(["begin", structuredClone(v)]);
      return {
        token: "draft",
        words: Array.from({ length: 12 }, (_, i) => "fixture" + i),
        indices: [0, 4, 8],
        address: wallet.address,
      };
    },
    authConfirm: async (v) => {
      calls.push(["confirm", structuredClone(v)]);
      return structuredClone(open);
    },
    authUnlock: async (v) => {
      calls.push(["unlock", v.password]);
      if (v.password !== "correct-test-password") throw Error("密码错误");
      return structuredClone(open);
    },
    authLock: async () => ({ initialized: true, locked: true }),
    walletBackup: async () => ({ words: ["fixture", "public", "test"] }),
    walletSelect: async () => structuredClone(open),
    status: async () => ({
      nodes: [{ id: "n", name: "test", chainId: "chain" }],
    }),
    governanceState: async () => ({
      chainId: "chain",
      height: "12",
      authority: "original-authority",
      governors: [],
      threshold: 0,
      founder: { beneficiary: "" },
      records: record ? [record] : [],
    }),
    governancePrepare: async (v) => {
      calls.push(["prepare", v]);
      record = {
        id: "tx",
        chainId: "chain",
        action: v.action,
        governors: v.governors,
        threshold: v.threshold,
        signers: [{ address: "original-authority", signed: false }],
        timeoutHeight: "212",
        status: "prepared",
      };
    },
  };
  w.cosmos = api;
  w.eval(
    await readFile(
      new URL("./cosmos/governance-panel.mjs", import.meta.url),
      "utf8",
    ),
  );
  w.eval(source);
  await flush();
  const $ = (id) => w.document.getElementById(id);
  return {
    w,
    $,
    api,
    calls,
    lock: () => locked(),
    click: async (id) => {
      $(id).click();
      await flush();
    },
    submit: async (id) => {
      $(id).dispatchEvent(new w.Event("submit", { cancelable: true }));
      await flush();
    },
  };
}
test("first run stays gated until mnemonic confirmation, then lock clears all secret fields", async (t) => {
  const p = await panel(t);
  assert.equal(p.w.cosmosUnlocked, false);
  assert.equal(p.$("first-wallet").hidden, false);
  await p.click("first-create");
  p.$("wallet-name").value = "new";
  p.$("wallet-password").value = p.$("wallet-password-repeat").value =
    "test-password-123";
  await p.submit("wallet-create-form");
  assert.equal(p.$("new-wallet-words").children.length, 12);
  assert.equal(p.$("wallet-password").value, "");
  assert.equal(p.w.cosmosUnlocked, false);
  for (let i = 0; i < 3; i++)
    p.$("confirm-word-" + i).value = "fixture" + [0, 4, 8][i];
  await p.click("confirm-wallet");
  assert.equal(p.w.cosmosUnlocked, true);
  assert.equal(p.$("wallet-dialog").open, false);
  assert.equal(p.$("new-wallet-words").children.length, 0);
  assert.equal(p.$("wallet-list").querySelector("img"), null);
  assert.match(p.$("wallet-list").textContent, /<img/);
  p.$("old-password").value = "temporary";
  p.lock();
  assert.equal(p.w.cosmosUnlocked, false);
  assert.equal(p.$("old-password").value, "");
  assert.equal(p.$("wallet-list").children.length, 0);
});
test("existing vault asks password and rejects incorrect unlock without exposing wallet cards", async (t) => {
  const p = await panel(t, { initialized: true, locked: true });
  assert.equal(p.$("unlock-form").hidden, false);
  assert.equal(p.$("first-wallet").hidden, true);
  p.$("unlock-password").value = "wrong";
  await p.submit("unlock-form");
  assert.match(p.$("auth-error").textContent, /密码错误/);
  assert.equal(p.$("unlock-password").value, "");
  assert.equal(p.w.cosmosUnlocked, false);
  p.$("unlock-password").value = "correct-test-password";
  await p.submit("unlock-form");
  assert.equal(p.w.cosmosUnlocked, true);
  assert.equal(p.$("auth-screen").hidden, true);
});
test("backup is password gated and a lock arriving during IPC prevents mnemonic display", async (t) => {
  const p = await panel(t, open);
  p.$("wallet-list").querySelectorAll("button")[1].click();
  let finish;
  p.api.walletBackup = () => new Promise((r) => (finish = r));
  p.$("sensitive-password").value = "password";
  const pending = p.submit("wallet-sensitive-form");
  await flush();
  p.lock();
  finish({ words: ["secret-fixture"] });
  await pending;
  await flush();
  assert.equal(p.$("backup-wallet-words").textContent, "");
  assert.equal(p.$("wallet-sensitive-dialog").open, false);
});
test("governance enablement follows live state and an unsigned authority transaction cannot be submitted", async (t) => {
  const p = await panel(t, open);
  await p.click("governance-nav");
  assert.equal(p.$("prepare-governance").disabled, false);
  assert.equal(p.$("prepare-founder").disabled, true);
  p.$("governors").value = "a\nb";
  await p.submit("governance-init-form");
  assert.match(p.$("governance-records").textContent, /original-authority/);
  assert.equal(
    [...p.$("governance-records").querySelectorAll("button")].find(
      (b) => b.textContent === "提交链上交易",
    ).disabled,
    true,
  );
  p.api.governanceState = async () => ({
    chainId: "chain",
    height: "13",
    authority: "original-authority",
    governors: [wallet.address, "other"],
    threshold: 2,
    founder: { beneficiary: "" },
    records: [],
  });
  await p.click("refresh-governance");
  assert.equal(p.$("prepare-governance").disabled, true);
  assert.equal(p.$("prepare-founder").disabled, false);
  p.api.governanceState = async () => {
    throw Error("offline");
  };
  await p.click("refresh-governance");
  assert.equal(p.$("prepare-founder").disabled, true);
});
