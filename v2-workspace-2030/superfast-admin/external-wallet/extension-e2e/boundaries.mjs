import assert from "node:assert/strict";
import { installAndConnect, prepareTransfer, until, has } from "./flows.mjs";

export async function boundaryCases({
  browser,
  panel,
  dapp,
  environment,
  publicKey,
  quotes,
  unchanged,
}) {
  const cases = environment.report.cases;
  const sign = () =>
    dapp
      .getByRole("button", { name: "确认并在 Snap 中签名", exact: true })
      .click();
  const openTransfer = async () => {
    await prepareTransfer(dapp, environment.recipient.publicKey);
    const intent = quotes.at(-1).intent;
    await sign();
    await panel.wait(
      (s) =>
        has("确认原生 SFAST 转账")(s) &&
        s.text.includes(new Date(intent.expiresAt).toISOString()),
    );
    return intent;
  };

  // Revoke first, while the original connected session is known to be idle.
  // Every approval below matches this quote's displayed expiration timestamp.
  await openTransfer();
  const permissions = () =>
    dapp.evaluate(() =>
      window.ethereum.request({ method: "wallet_getPermissions" }),
    );
  const beforePermissions = await permissions();
  assert(beforePermissions.some((p) => p.parentCapability === "wallet_snap"));
  await browser.page.goto(
    `chrome-extension://${browser.extensionID}/home.html#/snaps`,
  );
  await browser.page
    .getByText("superfast Native Wallet", { exact: true })
    .click();
  await browser.page.getByTestId("remove-snap-button").waitFor();
  await browser.page.getByText("Disconnect", { exact: true }).click();
  await until(async () => (await permissions()).length === 0);
  const state = await panel.read();
  const stillPending = state.text.includes("确认原生 SFAST 转账");
  if (stillPending) await panel.click({ testid: "confirmation-submit-button" });
  await dapp
    .getByRole("alert")
    .filter({ hasText: /权限已撤销|拒绝|reject|permission|not authorized/i })
    .waitFor();
  await unchanged();
  cases.revokedWhileConfirming = {
    passed: true,
    beforePermissions,
    afterPermissions: await permissions(),
    confirmationRemainedOpen: stillPending,
    approvedAfterRevocation: stillPending,
    noSubmit: true,
    unchangedBalances: true,
    error: await dapp.getByRole("alert").allTextContents(),
  };
  console.log(
    "PASS: actual permission revoked during pending confirmation; no broadcast.",
  );
  await dapp
    .getByRole("button", { name: "连接 MetaMask 开发 Snap", exact: true })
    .click();
  await installAndConnect(panel, dapp, environment.network, false);
  assert(
    (await dapp.locator("body").innerText()).includes("原始公钥：" + publicKey),
  );
  await panel.wait((s) => !s.text.includes("连接 superfast 原生钱包"));

  const expiring = await openTransfer();
  console.log(
    "Boundary: waiting for the actual signed quote deadline while confirmation stays open.",
  );
  await new Promise((r) =>
    setTimeout(r, Math.max(0, expiring.expiresAt - Date.now() + 300)),
  );
  await panel.click({ testid: "confirmation-submit-button" });
  await dapp.getByRole("alert").filter({ hasText: /过期/ }).waitFor();
  await panel.wait((s) => !s.text.includes("确认原生 SFAST 转账"));
  await unchanged();
  cases.expiredWhileConfirming = {
    passed: true,
    expiresAt: expiring.expiresAt,
    approvedAt: Date.now(),
    actualWallClock: true,
    noSubmit: true,
    unchangedBalances: true,
    error: await dapp.getByRole("alert").allTextContents(),
  };
  console.log(
    "PASS: actual quote expired while the confirmation stayed open; no broadcast.",
  );
  await dapp.getByRole("button", { name: "取消转账", exact: true }).click();

  await openTransfer();
  const nodeSelect = dapp.getByLabel("钱包网络节点", { exact: true });
  const beforeNode = await nodeSelect.inputValue();
  const otherNode = environment.store.nodes.find((n) => n.id !== beforeNode);
  assert(otherNode);
  await nodeSelect.selectOption(otherNode.id);
  await panel.click({ testid: "confirmation-submit-button" });
  await panel.wait((s) => !s.text.includes("确认原生 SFAST 转账"));
  await until(
    async () =>
      !(await dapp
        .getByRole("button", { name: "连接 MetaMask 开发 Snap", exact: true })
        .isDisabled()),
  );
  await unchanged();
  assert.equal(
    await dapp.getByRole("button", { name: "断开 Snap", exact: true }).count(),
    0,
  );
  cases.nodeChangedWhileConfirming = {
    passed: true,
    beforeNode,
    afterNode: otherNode.id,
    oldConfirmationApproved: true,
    noSubmit: true,
    unchangedBalances: true,
    reconnectRequired: true,
  };
  console.log(
    "PASS: changed node during confirmation and approved old intent; no broadcast. Immediate reconnection while provider RPC is pending is outside this assertion.",
  );
  console.log(
    "PASS: actual quote expiry, node change, and permission revocation during pending confirmation; no additional broadcast.",
  );
}
