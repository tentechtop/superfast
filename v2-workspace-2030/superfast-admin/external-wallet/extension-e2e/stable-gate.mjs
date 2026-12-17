// Real unmodified extension; only the unpublished npm package's HTTP responses
// are supplied by a local fixture. The MetaMask registry/allowlist is not changed.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { entropyWords } from "../../desktop/mnemonic.mjs";
import { launch, onboard, snapshot } from "./browser.mjs";
import { sidePanel } from "./side-panel.mjs";
import { until, has } from "./flows.mjs";
import { SNAP_TARGETS } from "../../shared/snap-policy.mjs";
const admin = resolve(
  new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
);
const root = (
    await readFile(join(admin, ".local/active-stable-snap-e2e.txt"), "utf8")
  ).trim(),
  old = (
    await readFile(join(admin, ".local/active-snap-extension-e2e.txt"), "utf8")
  ).trim();
assert(
  root.startsWith(join(admin, ".local") + "\\") &&
    root.includes("snap-extension-e2e-stable-"),
);
const version = JSON.parse(
    await readFile(join(admin, "package.json"), "utf8"),
  ).version,
  pointer = JSON.parse(
    await readFile(join(admin, ".local/active-snap-candidate.json"), "utf8"),
  ),
  report = JSON.parse(await readFile(pointer.preflight, "utf8"));
const bytes = await readFile(report.archive),
  pkg = JSON.parse(
    await readFile(
      join(resolve(pointer.preflight, ".."), "package/package.json"),
      "utf8",
    ),
  );
const flask = process.argv.includes("--flask-control"),
  target = SNAP_TARGETS.stable,
  password = randomBytes(24).toString("hex"),
  mnemonic = entropyWords(randomBytes(16));
const evidence = {
  scope:
    "Actual extension installation gate with local npm-registry fixture; no publication, allowlist override, private controller or transaction",
  flaskControl: flask,
  startedAt: new Date().toISOString(),
  npmSource: target.id,
  version: target.version,
  fixtureArchiveSHA256: report.archiveSHA256,
  metadataRequests: 0,
  tarballRequests: 0,
  complete: false,
};
const server = createServer((req, res) => {
  if (req.headers.host !== "127.0.0.1:39765") {
    res.writeHead(403);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/html",
    "Cache-Control": "no-store",
  });
  res.end(
    '<!doctype html><title>Isolated stable Snap gate</title><button id="local">Test local source</button><button id="npm">Test npm candidate</button>',
  );
});
let browser, panel, dapp;
try {
  await new Promise((r, j) => {
    server.once("error", j);
    server.listen(39765, "127.0.0.1", r);
  });
  browser = await launch(root, {
    browserPath: join(old, "chrome-stable/chrome-win64/chrome.exe"),
    extensionPath: flask
      ? join(old, "flask-13.50-extension")
      : join(root, "metamask-stable"),
  });
  const registryBytes = await readFile(join(root, "official-registry.json")),
    signatureBytes = await readFile(
      join(root, "official-registry-signature.json"),
    );
  const { verify } = createRequire(import.meta.url)(
    "../snap/node_modules/@metamask/snaps-registry",
  );
  assert(
    await verify({
      registry: registryBytes.toString(),
      signature: JSON.parse(signatureBytes),
      publicKey:
        "0x025b65308f0f0fb8bc7f7ff87bfc296e0330eee5d3c1d1ee4a048b2fd6a86fa0a6",
    }),
  );
  evidence.officialRegistry = {
    source: "https://acl.execution.metamask.io/latest/",
    registrySHA256: createHash("sha256").update(registryBytes).digest("hex"),
    signatureSHA256: createHash("sha256").update(signatureBytes).digest("hex"),
    signatureVerified: true,
    replayedUnmodified: true,
  };
  evidence.registryRequests = 0;
  await browser.context.route(
    (u) =>
      u.origin === "https://acl.execution.metamask.io" &&
      ["/latest/registry.json", "/latest/signature.json"].includes(u.pathname),
    (route) => {
      evidence.registryRequests++;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: route.request().url().includes("signature.json")
          ? signatureBytes
          : registryBytes,
      });
    },
  );
  await browser.context.route(
    "https://registry.npmjs.org/**",
    async (route) => {
      const url = new URL(route.request().url()),
        path = decodeURIComponent(url.pathname);
      if (!path.includes("@superfast/native-wallet-snap"))
        return route.abort("blockedbyclient");
      if (path.endsWith(".tgz")) {
        evidence.tarballRequests++;
        return route.fulfill({
          status: 200,
          contentType: "application/octet-stream",
          body: bytes,
        });
      }
      evidence.metadataRequests++;
      const data = {
        ...pkg,
        dist: {
          tarball: `https://registry.npmjs.org/@superfast/native-wallet-snap/-/native-wallet-snap-${pkg.version}.tgz`,
          shasum: report.npmSHA1,
          integrity: report.npmIntegrity,
        },
      };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          path.endsWith("/" + pkg.version)
            ? data
            : {
                name: pkg.name,
                "dist-tags": { latest: pkg.version },
                versions: { [pkg.version]: data },
              },
        ),
      });
    },
  );
  await onboard(browser.page, password, mnemonic, { flask });
  dapp = await browser.context.newPage();
  await dapp.goto("http://127.0.0.1:39765/");
  await dapp.evaluate(({ id, version }) => {
    const begin = (snapID) => {
      window.__gate = { state: "pending" };
      window.ethereum
        .request({
          method: "wallet_requestSnaps",
          params: { [snapID]: { version } },
        })
        .then(
          (r) => {
            window.__gate = { state: "resolved", result: r };
          },
          (e) => {
            window.__gate = {
              state: "rejected",
              code: e.code,
              message: e.message,
            };
          },
        );
    };
    document.getElementById("local").onclick = () =>
      begin("local:http://localhost:8080");
    document.getElementById("npm").onclick = () => begin(id);
  }, target);
  await dapp.getByText("Test npm candidate", { exact: true }).click();
  {
    await until(async () => {
      const c = await browser.context.browser().newBrowserCDPSession();
      try {
        return (await c.send("Target.getTargets")).targetInfos.some((t) =>
          t.url.startsWith(
            `chrome-extension://${browser.extensionID}/sidepanel.html`,
          ),
        );
      } finally {
        await c.detach();
      }
    });
    panel = await sidePanel(browser.context, browser.extensionID);
    evidence.dialogs = [];
    let previous = "";
    const end = Date.now() + 25000;
    while (Date.now() < end) {
      if ((await dapp.evaluate(() => window.__gate)).state !== "pending") break;
      const state = await panel.read(),
        marker = state.url + state.text;
      const ready = (id) =>
        state.buttons.some((b) => b.testid === id && !b.disabled);
      if (marker !== previous) {
        evidence.dialogs.push(state);
        previous = marker;
      }
      if (state.text.includes("Third-party software notice")) {
        await panel.evaluate(
          `(()=>{const e=document.querySelector('.snap-privacy-warning__content');e.scrollTop=e.scrollHeight;return true;})()`,
        );
        if (state.buttons.some((b) => b.text === "Accept" && !b.disabled))
          await panel.click({ text: "Accept" });
      } else if (
        state.buttons.some((b) => b.testid === "snap-install-warning-checkbox")
      ) {
        if (
          state.buttons.some(
            (b) => b.testid === "snap-install-warning-checkbox" && !b.checked,
          )
        )
          await panel.click({ testid: "snap-install-warning-checkbox" });
        else if (ready("snap-install-warning-modal-confirm"))
          await panel.click({ testid: "snap-install-warning-modal-confirm" });
      } else if (state.text.includes("Add to MetaMask")) {
        await panel.evaluate(
          `(()=>{const e=document.querySelector('.snap-install__content');e.scrollTop=e.scrollHeight;return true;})()`,
        );
        if (ready("page-container-footer-next"))
          await panel.click({ testid: "page-container-footer-next" });
      } else if (ready("page-container-footer-next"))
        await panel.click({ testid: "page-container-footer-next" });
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  await until(
    async () => (await dapp.evaluate(() => window.__gate)).state !== "pending",
  );
  evidence.npmCandidate = await dapp.evaluate(() => window.__gate);
  evidence.connectedSnaps = await dapp.evaluate(() =>
    window.ethereum.request({ method: "wallet_getSnaps" }),
  );
  assert(
    evidence.tarballRequests > 0,
    "Registry fixture must actually have served the candidate",
  );
  if (flask) {
    assert.equal(evidence.npmCandidate.state, "resolved");
    assert.equal(evidence.connectedSnaps[target.id].version, target.version);
  } else {
    assert.equal(evidence.npmCandidate.state, "rejected");
    assert.match(evidence.npmCandidate.message, /not on the allowlist/i);
    assert(!evidence.connectedSnaps[target.id]);
  }
  evidence.complete = true;
  evidence.browser = browser.context.browser().version();
  evidence.extension = flask ? "13.50.0-flask.0" : "13.53.0";
} catch (e) {
  evidence.error = e.message
    .replaceAll(password, "[redacted]")
    .replaceAll(mnemonic, "[redacted]");
  if (dapp)
    evidence.pending = await dapp
      .evaluate(() => window.__gate)
      .catch(() => null);
  if (browser)
    evidence.pages = await Promise.all(
      browser.context.pages().map((p) => snapshot(p)),
    );
  process.exitCode = 1;
} finally {
  await panel?.close().catch(() => {});
  await browser?.context.close();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  evidence.finishedAt = new Date().toISOString();
  evidence.ownedBrowserAndServerClosed = true;
  const encoded = JSON.stringify(evidence, null, 2);
  await writeFile(
    join(
      root,
      (flask ? "flask-npm-control-" : "stable-install-gate-") +
        Date.now() +
        ".json",
    ),
    encoded,
  );
  await writeFile(
    join(root, flask ? "flask-npm-control.json" : "stable-install-gate.json"),
    encoded,
  );
  console.log(encoded);
}
