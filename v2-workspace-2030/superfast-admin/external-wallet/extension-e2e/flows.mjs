import assert from "node:assert/strict";
export const pause = () => new Promise((r) => setTimeout(r, 100));
export const has = (text) => (s) => s.text.includes(text);
const enabled = (id) => (s) =>
  s.buttons.some((b) => b.testid === id && !b.disabled);
export async function until(predicate) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await predicate()) return;
    await pause();
  }
  throw new Error("Expected public wallet state did not appear");
}
export async function installAndConnect(panel, dapp, network, first) {
  await panel.wait(has("Connection request"));
  if (first) {
    await panel.wait(has("Third-party software notice"));
    await panel.evaluate(
      `(()=>{const e=document.querySelector('.snap-privacy-warning__content');e.scrollTop=e.scrollHeight;return true;})()`,
    );
    await panel.wait((s) =>
      s.buttons.some((b) => b.text === "Accept" && !b.disabled),
    );
    await panel.click({ text: "Accept" });
    await panel.wait((s) => !s.text.includes("Third-party software notice"));
  }
  await panel.click({ testid: "page-container-footer-next" });
  await panel.wait(has("Add to MetaMask"));
  await panel.evaluate(
    `(()=>{const e=document.querySelector('.snap-install__content');e.scrollTop=e.scrollHeight;return true;})()`,
  );
  await panel.wait(enabled("page-container-footer-next"));
  await panel.click({ testid: "page-container-footer-next" });
  await panel.wait(enabled("snap-install-warning-checkbox"));
  await panel.click({ testid: "snap-install-warning-checkbox" });
  await panel.wait(enabled("snap-install-warning-modal-confirm"));
  await panel.click({ testid: "snap-install-warning-modal-confirm" });
  await panel.wait(has("Installation complete"));
  await panel.click({ testid: "page-container-footer-next" });
  const dialog = await panel.wait(has("连接 superfast 原生钱包"));
  assert(dialog.text.includes(network.chainID));
  assert(dialog.text.includes(network.chainIdentity));
  await panel.click({ testid: "confirmation-submit-button" });
  await until(
    async () =>
      !(await dapp
        .getByRole("button", { name: "连接 MetaMask 开发 Snap", exact: true })
        .isDisabled()),
  );
  await dapp.getByRole("button", { name: "断开 Snap", exact: true }).waitFor();
  return dialog;
}
export async function prepareTransfer(dapp, recipient) {
  await dapp.getByLabel("收款地址", { exact: true }).fill("raw:" + recipient);
  await dapp.getByLabel("转账金额", { exact: true }).fill("0.000000001");
  await dapp
    .getByRole("button", { name: "预估手续费并核对", exact: true })
    .click();
  await dapp
    .getByRole("button", { name: "确认并在 Snap 中签名", exact: true })
    .waitFor();
}
