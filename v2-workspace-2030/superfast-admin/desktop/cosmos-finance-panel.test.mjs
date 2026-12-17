import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

test("reward address flow identifies the current wallet and reviews both addresses", async (t) => {
  const html = await readFile(new URL("./cosmos/index.html", import.meta.url), "utf8");
  const source = await readFile(new URL("./cosmos/finance-panel.mjs", import.meta.url), "utf8");
  const dom = new JSDOM(html, { runScripts: "outside-only" }), w = dom.window;
  t.after(() => w.close());
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.cosmosUnlocked = true;
  const oldAddress = "superfast1old", newAddress = "superfast1new", calls = [];
  const state = { chainId: "superfast-local-123", genesisSHA256: "a".repeat(64), height: "4", address: oldAddress,
    ethereum: "0x123", spendable: "2000000000000000000", delegated: "0", unbondingTotal: "0", rewards: "0",
    commission: "0", withdrawAddress: oldAddress, ownValidator: "superfastvaloper1own", unbondingSeconds: "604800",
    validators: [], delegations: [], unbonding: [], records: [] };
  w.cosmos = {
    authStatus: async () => ({ locked: false, activeId: "w1", wallets: [{ id: "w1", name: "钱包一" }] }),
    status: async () => ({ nodes: [{ id: "n1", name: "节点一", chainId: state.chainId }] }),
    walletOverview: async () => state,
    walletPrepare: async (v) => { calls.push(v); return { id: "tx1", chainId: state.chainId,
      intent: { action: v.action, sender: oldAddress, previousRecipient: oldAddress, recipient: v.recipient },
      fee: "1000000000000000", timeoutHeight: "204" }; },
    walletSubmit: async (v) => { calls.push(v); return { status: "submitted" }; },
  };
  w.eval(source);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  w.document.getElementById("earnings-nav").click(); await tick(); await tick();
  const button = [...w.document.querySelectorAll("#earnings-finance button")].find((b) => b.textContent === "修改收益地址");
  assert.ok(button);
  assert.match(w.document.getElementById("earnings-finance").textContent, /佣金同样领取到此地址/);
  button.click();
  const recipient = w.document.getElementById("finance-recipient");
  assert.equal(recipient.value, oldAddress);
  recipient.value = newAddress;
  w.document.getElementById("finance-form").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await tick();
  assert.equal(calls[0].action, "withdraw-address");
  assert.equal(calls[0].walletId, "w1");
  assert.equal(calls[0].recipient, newAddress);
  assert.match(w.document.getElementById("finance-review").textContent, /原收益地址：superfast1old/);
  assert.match(w.document.getElementById("finance-review").textContent, /到账地址：superfast1new/);
  w.document.getElementById("finance-password").value = "test-password";
  w.document.getElementById("finance-form").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await tick(); await tick();
  assert.equal(calls[1].id, "tx1");
  assert.equal(w.document.getElementById("finance-password").value, "");
});
