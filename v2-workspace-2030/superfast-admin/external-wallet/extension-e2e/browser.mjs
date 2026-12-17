import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

export async function isolated(page, expression) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const frames = await cdp.send("Page.getFrameTree"),
      world = await cdp.send("Page.createIsolatedWorld", {
        frameId: frames.frameTree.frame.id,
        worldName: "superfast-extension-acceptance",
      });
    const value = await cdp.send("Runtime.evaluate", {
      contextId: world.executionContextId,
      returnByValue: true,
      expression,
    });
    if (value.exceptionDetails)
      throw new Error("Isolated DOM operation failed");
    return value.result.value;
  } finally {
    await cdp.detach();
  }
}
export async function snapshot(page) {
  return JSON.parse(
    await isolated(
      page,
      `JSON.stringify({url:location.origin+location.pathname+(location.protocol==='chrome-extension:'?location.hash.split('?')[0]:''),text:location.hash.includes('recovery-phrase')?'[synthetic mnemonic form omitted]':document.body.innerText.slice(-6500),buttons:[...document.querySelectorAll('button,[role=button]')].map(e=>({text:e.textContent,aria:e.getAttribute('aria-label'),testid:e.getAttribute('data-testid'),disabled:e.disabled})),inputs:[...document.querySelectorAll('input,textarea')].map(e=>({type:e.type,id:e.id,placeholder:e.placeholder,testid:e.getAttribute('data-testid')}))})`,
    ),
  );
}
export async function launch(root, options = {}) {
  const profile = join(root, "acceptance-profile-" + Date.now());
  await mkdir(profile);
  const extension =
    options.extensionPath || join(root, "flask-13.50-extension");
  const context = await chromium.launchPersistentContext(profile, {
    executablePath:
      options.browserPath ||
      join(root, "chrome-stable/chrome-win64/chrome.exe"),
    headless: true,
    chromiumSandbox: true,
    locale: "en-US",
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      "--lang=en-US",
      "--host-resolver-rules=MAP localhost 127.0.0.2",
    ],
  });
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    return u.protocol === "chrome-extension:" ||
      ["localhost", "127.0.0.1", "127.0.0.2"].includes(u.hostname)
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  context.setDefaultTimeout(10000);
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionID = worker.url().split("/")[2];
  let page =
    context.pages().find((p) => p.url().includes("home.html")) ||
    (await context.newPage());
  await page.goto(`chrome-extension://${extensionID}/home.html`);
  return { context, page, extensionID, profile };
}
export async function onboard(page, password, mnemonic, options = {}) {
  if (options.flask !== false)
    await page
      .getByRole("button", { name: "I accept the risks", exact: true })
      .click();
  await page.getByTestId("onboarding-import-wallet").click();
  await page.getByTestId("onboarding-import-with-srp-button").click();
  await page.getByTestId("srp-input-import__srp-note").waitFor();
  // Fresh synthetic mnemonic, never logged/persisted by the driver. DOM paste
  // uses no system clipboard and stays within the isolated extension profile.
  await isolated(
    page,
    `(()=>{const el=document.querySelector('[data-testid="srp-input-import__srp-note"]');const data=new DataTransfer();data.setData('text/plain',${JSON.stringify(mnemonic)});el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));return true;})()`,
  );
  await page.getByTestId("import-srp-confirm").click();
  await page.getByTestId("create-password-new-input").fill(password);
  await page.getByTestId("create-password-confirm-input").fill(password);
  await page.getByTestId("create-password-terms").click();
  await page.getByTestId("create-password-submit").click();
  await page.waitForURL((u) => !u.hash.includes("create-password"), {
    timeout: 30000,
  });
  await page.getByTestId("passkey-maybe-later-button").click();
  await page.getByTestId("metametrics-i-agree").waitFor();
  for (const id of [
    "metametrics-checkbox",
    "metametrics-data-collection-checkbox",
  ]) {
    const cb = page.getByTestId(id);
    if ((await cb.getAttribute("data-checked")) === "true") await cb.click();
  }
  await page.getByTestId("metametrics-i-agree").click();
  await page.getByTestId("onboarding-complete-done").click();
  // Chrome opens the side panel; like the upstream E2E flow, open its home route.
  await page.goto(page.url().split("/home.html")[0] + "/home.html");
  await page.getByTestId("account-options-menu-button").waitFor();
}
