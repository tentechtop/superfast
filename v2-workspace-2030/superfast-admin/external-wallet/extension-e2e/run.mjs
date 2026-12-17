import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { launch, onboard, snapshot } from "./browser.mjs";
import { sidePanel } from "./side-panel.mjs";
import { installAndConnect, prepareTransfer, until, has } from "./flows.mjs";
import { testEnvironment, adminRoot } from "./environment.mjs";
import { entropyWords } from "../../desktop/mnemonic.mjs";
import { boundaryCases } from "./boundaries.mjs";
const boundaries = process.argv.includes("--boundaries");
const resultName = boundaries
  ? `actual-extension-boundaries-${Date.now()}.json`
  : "actual-extension-acceptance.json";
const root = resolve(
  (
    await readFile(
      new URL("../../.local/active-snap-extension-e2e.txt", import.meta.url),
      "utf8",
    )
  ).trim(),
);
assert(
  root.startsWith(resolve(adminRoot, ".local") + "\\") &&
    root.includes("snap-extension-e2e-"),
  "Fresh isolated environment required",
);
const password = randomBytes(24).toString("hex"),
  mnemonic = entropyWords(randomBytes(16)),
  snapID = "local:http://localhost:8080";
let browser,
  environment,
  panel,
  dapp,
  submitRequests = 0;
const quotes = [],
  submissions = [];
try {
  const official = JSON.parse(
    await readFile(join(root, "flask-13.50-verified.json"), "utf8"),
  );
  assert.equal(
    createHash("sha256")
      .update(await readFile(join(root, "metamask-chrome-13.50.0-flask.0.zip")))
      .digest("hex"),
    official.sha256,
  );
  browser = await launch(root);
  await onboard(browser.page, password, mnemonic);
  console.log(
    "Actual Flask: random synthetic wallet imported through UI; non-loopback requests blocked.",
  );
  process.env.GOMAXPROCS = "2";
  environment = await testEnvironment(root);
  const report = environment.report;
  report.cases = {};
  report.complete = false;
  report.actualExtension = {
    ...official,
    browser: browser.context.browser().version(),
    headless: true,
    chromiumSandbox: true,
    newProfile: browser.profile,
    loopbackRequestsOnly: true,
  };
  report.snapManifest = JSON.parse(
    await readFile(
      new URL("../snap/snap.manifest.json", import.meta.url),
      "utf8",
    ),
  );
  report.snapBundleSHA256 = createHash("sha256")
    .update(await readFile(new URL("../snap/dist/bundle.js", import.meta.url)))
    .digest("hex");
  dapp = await browser.context.newPage();
  dapp.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/wallet/submit"))
      submitRequests++;
  });
  dapp.on("response", async (r) => {
    if (r.request().method() !== "POST") return;
    if (r.url().endsWith("/api/wallet/quote")) quotes.push(await r.json());
    if (r.url().endsWith("/api/wallet/submit"))
      submissions.push(await r.json());
  });
  await dapp.goto(`http://127.0.0.1:39765/#${environment.admin.token}`);
  await dapp.getByRole("button", { name: "钱包", exact: true }).click();
  await dapp.getByLabel("MetaMask 接入方式").selectOption("flask");
  await dapp
    .getByRole("button", { name: "连接 MetaMask 开发 Snap", exact: true })
    .click();
  await until(async () => {
    const c = await browser.context.browser().newBrowserCDPSession();
    try {
      return (await c.send("Target.getTargets")).targetInfos.some((t) =>
        t.url.includes("/sidepanel.html"),
      );
    } finally {
      await c.detach();
    }
  });
  panel = await sidePanel(browser.context, browser.extensionID);
  const connectDialog = await installAndConnect(
    panel,
    dapp,
    environment.network,
    true,
  );
  const publicKey = (await dapp.locator("body").innerText()).match(
    /原始公钥[\s：:]*([1-9A-HJ-NP-Za-km-z]{32,44})/,
  )?.[1];
  assert(publicKey);
  const installed = await dapp.evaluate(() =>
    window.ethereum.request({ method: "wallet_getSnaps" }),
  );
  assert.equal(installed[snapID]?.enabled, true);
  report.cases.connect = {
    passed: true,
    publicKey,
    dialog: connectDialog,
    installed: installed[snapID],
  };
  await environment.fund(environment.recipient.publicKey);
  report.recipientFunding = report.externalFunding;
  await environment.fund(publicKey);
  await dapp
    .getByRole("button", { name: "刷新余额与记录", exact: true })
    .click();
  const beforeSender = await environment.balance(publicKey),
    beforeRecipient = await environment.balance(
      environment.recipient.publicKey,
    );
  await prepareTransfer(dapp, environment.recipient.publicKey);
  const quote = quotes.at(-1);
  await dapp
    .getByRole("button", { name: "确认并在 Snap 中签名", exact: true })
    .click();
  const dialog = await panel.wait(has("确认原生 SFAST 转账"));
  assert(dialog.text.includes(environment.recipient.publicKey));
  assert(dialog.text.includes(quote.intent.feeLamports));
  assert(dialog.text.includes(environment.network.chainIdentity));
  await panel.click({ testid: "confirmation-submit-button" });
  await until(() => submissions.length === 1);
  const sent = submissions[0];
  assert(sent.signature);
  const receipt = await environment.finalize(sent.signature);
  const stableSender = await environment.balance(publicKey),
    stableRecipient = await environment.balance(
      environment.recipient.publicKey,
    );
  assert.equal(
    BigInt(beforeSender) - BigInt(stableSender),
    1n + BigInt(quote.intent.feeLamports),
  );
  assert.equal(BigInt(stableRecipient) - BigInt(beforeRecipient), 1n);
  report.cases.transfer = {
    passed: true,
    quote,
    dialog,
    signature: sent.signature,
    receipt,
    beforeSender,
    afterSender: stableSender,
    beforeRecipient,
    afterRecipient: stableRecipient,
  };
  console.log(
    "Actual extension transfer finalized: recipient +1 lamport; sender paid authoritative fee.",
  );
  const unchanged = async () => {
    assert.equal(submitRequests, 1);
    assert.equal(await environment.balance(publicKey), stableSender);
    assert.equal(
      await environment.balance(environment.recipient.publicKey),
      stableRecipient,
    );
  };
  await prepareTransfer(dapp, environment.recipient.publicKey);
  await dapp
    .getByRole("button", { name: "确认并在 Snap 中签名", exact: true })
    .click();
  await panel.wait(has("确认原生 SFAST 转账"));
  await panel.click({ testid: "confirmation-cancel-button" });
  await dapp
    .getByRole("alert")
    .filter({ hasText: /取消|拒绝|reject/i })
    .waitFor();
  await unchanged();
  report.cases.reject = {
    passed: true,
    error: await dapp.getByRole("alert").allTextContents(),
    noSubmit: true,
    unchangedBalances: true,
  };
  await dapp.getByRole("button", { name: "取消转账", exact: true }).click();
  const lockQuote = await environment.quote(publicKey);
  if (!(await browser.page.getByTestId("global-menu-lock").isVisible()))
    await browser.page.getByTestId("account-options-menu-button").click();
  await browser.page.getByTestId("global-menu-lock").click();
  await browser.page.getByTestId("unlock-password").waitFor();
  await dapp.evaluate((intent) => {
    window.__superfastLockProbe = { state: "pending" };
    window.ethereum
      .request({
        method: "wallet_invokeSnap",
        params: {
          snapId: "local:http://localhost:8080",
          request: { method: "superfast_transfer", params: intent },
        },
      })
      .then(
        (r) => {
          window.__superfastLockProbe = {
            state: "resolved",
            hasSignature: typeof r?.signatureHex === "string",
          };
        },
        (e) => {
          window.__superfastLockProbe = {
            state: "rejected",
            code: e.code,
            message: e.message,
          };
        },
      );
  }, lockQuote.intent);
  await panel.wait((s) => s.url.includes("#/unlock"));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(
    (await dapp.evaluate(() => window.__superfastLockProbe)).state,
    "pending",
  );
  await unchanged();
  await panel.fill("unlock-password", password);
  await panel.click({ testid: "unlock-submit" });
  await panel.wait(has("确认原生 SFAST 转账"));
  await panel.click({ testid: "confirmation-cancel-button" });
  await until(
    async () =>
      (await dapp.evaluate(() => window.__superfastLockProbe)).state ===
      "rejected",
  );
  await unchanged();
  report.cases.lock = {
    passed: true,
    lockedRequestStayedPending: true,
    unlockRequired: true,
    afterUnlockStillRequiredTransferConfirmation: true,
    result: await dapp.evaluate(() => window.__superfastLockProbe),
    noSubmit: true,
    unchangedBalances: true,
  };
  await prepareTransfer(dapp, environment.recipient.publicKey);
  const permissions = () =>
    dapp.evaluate(() =>
      window.ethereum.request({ method: "wallet_getPermissions" }),
    );
  const permissionsBefore = await permissions();
  assert(permissionsBefore.some((p) => p.parentCapability === "wallet_snap"));
  await browser.page.goto(
    `chrome-extension://${browser.extensionID}/home.html#/snaps`,
  );
  await browser.page
    .getByText("superfast Native Wallet", { exact: true })
    .click();
  await browser.page.getByTestId("remove-snap-button").waitFor();
  await browser.page.getByText("Disconnect", { exact: true }).click();
  await until(async () => (await permissions()).length === 0);
  const permissionsAfter = await permissions();
  await dapp
    .getByRole("button", { name: "确认并在 Snap 中签名", exact: true })
    .click();
  await dapp
    .getByRole("alert")
    .filter({ hasText: /权限已撤销/ })
    .waitFor();
  await unchanged();
  report.cases.revoke = {
    passed: true,
    action: "Actual MetaMask Snap settings > Connected sites > Disconnect",
    permissionsBefore,
    permissionsAfter,
    error: await dapp.getByRole("alert").allTextContents(),
    noSubmit: true,
    unchangedBalances: true,
  };
  const cancelRevokedQuote = dapp.getByRole("button", {
    name: "取消转账",
    exact: true,
  });
  if (await cancelRevokedQuote.isVisible()) await cancelRevokedQuote.click();
  await dapp
    .getByRole("button", { name: "连接 MetaMask 开发 Snap", exact: true })
    .click();
  await installAndConnect(panel, dapp, environment.network, false);
  assert(
    (await dapp.locator("body").innerText()).includes("原始公钥：" + publicKey),
  );
  await unchanged();
  report.cases.regrant = {
    passed: true,
    samePublicKey: true,
    explicitInstallAndConnectRequired: true,
    noAutomaticResend: true,
  };
  await dapp
    .getByRole("button", { name: "刷新余额与记录", exact: true })
    .click();
  await dapp.getByText(sent.signature, { exact: true }).first().waitFor();
  assert(!(await dapp.locator("body").innerText()).includes("1970"));
  report.missingHistoryTimestampIsUnknown = true;
  if (boundaries)
    await boundaryCases({
      browser,
      panel,
      dapp,
      environment,
      publicKey,
      quotes,
      unchanged,
    });
  report.finalSubmitRequests = submitRequests;
  report.complete = true;
  console.log(
    "PASS: actual connect / transfer / reject / lock / revoke / regrant; one transfer submitted.",
  );
} catch (e) {
  if (panel && environment)
    environment.report.failurePanel = await panel.read().catch(() => undefined);
  if (browser)
    await writeFile(
      join(root, "last-ui.json"),
      JSON.stringify(
        await Promise.all(
          browser.context
            .pages()
            .filter((p) => !p.isClosed())
            .map((p) => snapshot(p)),
        ),
        null,
        2,
      ),
    ).catch(() => {});
  let message = e.message
    .replaceAll(password, "[synthetic password redacted]")
    .replaceAll(mnemonic, "[synthetic mnemonic redacted]");
  if (environment) {
    message = message.replaceAll(environment.admin.token, "[session redacted]");
    environment.report.error = message;
    environment.report.complete = false;
  }
  console.error(message);
  process.exitCode = 1;
} finally {
  await panel?.close().catch(() => {});
  await browser?.context.close();
  await environment?.close();
  if (environment)
    await writeFile(
      join(root, resultName),
      JSON.stringify(environment.report, null, 2),
    );
  console.log(`Public result: ${join(root, resultName)}`);
}
