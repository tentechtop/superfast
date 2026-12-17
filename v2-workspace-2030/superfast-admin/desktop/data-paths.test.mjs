import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { configureDataPaths, resolveDataPaths } from "./data-paths.mjs";
import { ProfileStore } from "./profiles.mjs";
import { WalletVault } from "./wallets.mjs";
import {
  programFilesManifest,
  installManifest,
} from "../tools/nsis-program-files.mjs";

const options = (directory) => ({
  packaged: true,
  executable: join(directory, "superfast Node.exe"),
});
const fakeApp = () => {
  const paths = {};
  return {
    paths,
    setPath: (name, value) => (paths[name] = value),
    setAppLogsPath: (value) => (paths.logs = value),
  };
};

test("installed and portable data follows the stable executable, not CWD or the extracted image", () => {
  const installed = resolve("F:/Apps/superfast Node");
  const portable = resolve("F:/Portable/节点面板");
  assert.equal(
    resolveDataPaths(options(installed)).dataDirectory,
    join(installed, "data"),
  );
  const paths = resolveDataPaths({
    ...options(resolve("C:/Temp/extracted")),
    portableExecutable: join(portable, "superfast Portable.exe"),
  });
  assert.equal(paths.installationDirectory, portable);
  assert.equal(paths.dataDirectory, join(portable, "data"));
  assert.equal(
    resolveDataPaths({
      ...options(resolve("C:/Temp/extracted")),
      portableExecutable: join(portable, "superfast Cosmos Portable.exe"),
      dataScope: "cosmos",
    }).dataDirectory,
    join(portable, "data", "cosmos"),
  );
  assert.throws(() =>
    resolveDataPaths({
      ...options(installed),
      portableExecutable: "relative.exe",
    }),
  );
  const developmentDirectory = resolve("F:/workspace/admin");
  assert.equal(
    resolveDataPaths({ packaged: false, developmentDirectory }).dataDirectory,
    join(developmentDirectory, ".local", "desktop", "data"),
  );
  assert.throws(() =>
    resolveDataPaths({
      ...options(installed),
      smokeRoot: resolve("ordinary-data"),
    }),
  );
});

test("config, encrypted wallets and Chromium paths stay in the install, reopen unchanged and do not adopt legacy records", async () => {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-install-data-"),
  );
  // Keep stage evidence; no real installation, AppData, user keys or chain touched.
  const installation = join(stage, "程序 位置");
  const app = fakeApp();
  const paths = configureDataPaths(app, options(installation));
  assert.deepEqual(app.paths, {
    userData: paths.dataDirectory,
    sessionData: paths.sessionDirectory,
    crashDumps: paths.crashDirectory,
    logs: paths.logsDirectory,
  });
  const legacy = join(stage, "synthetic-AppData");
  await mkdir(legacy);
  const oldRecords = '{"nodes":[{"stale":"deleted ledger"}]}\n';
  await writeFile(join(legacy, "nodes.json"), oldRecords);
  const store = new ProfileStore(
    paths.dataDirectory,
    join(stage, "not-executed.exe"),
  );
  assert.deepEqual(await store.load(), []);
  const ledger = join(stage, "独立 账本盘");
  await mkdir(ledger);
  await store.selectLedgerDirectory(ledger);
  const vault = new WalletVault(paths.dataDirectory);
  const wallet = await vault.create({
    name: "Synthetic install test",
    password: "synthetic-install-test-password",
  });
  const backup = await vault.backup(wallet.id);
  assert(vault.directory.startsWith(paths.dataDirectory));
  const preferences = '{"closeToTray":true,"launchAtLogin":false}\n';
  await writeFile(join(paths.dataDirectory, "settings.json"), preferences);
  const reopenedPaths = configureDataPaths(fakeApp(), options(installation));
  const reopenedStore = new ProfileStore(
    reopenedPaths.dataDirectory,
    join(stage, "new-version.exe"),
  );
  await reopenedStore.load();
  assert.equal(reopenedStore.ledgerDirectory, ledger);
  assert.equal(
    await new WalletVault(reopenedPaths.dataDirectory).backup(wallet.id),
    backup,
  );
  assert.equal(
    await readFile(join(reopenedPaths.dataDirectory, "settings.json"), "utf8"),
    preferences,
  );
  assert.equal(await readFile(join(legacy, "nodes.json"), "utf8"), oldRecords);
  const other = configureDataPaths(
    fakeApp(),
    options(join(stage, "另一安装位置")),
  );
  assert.deepEqual(await new WalletVault(other.dataDirectory).list(), []);
  assert.deepEqual(
    await new ProfileStore(other.dataDirectory, "not-used").load(),
    [],
  );
  assert(
    !(await readdir(paths.dataDirectory)).some((name) =>
      name.startsWith(".write-"),
    ),
  );
});

test("unavailable install data fails before configuring Electron and never selects another directory", async () => {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-data-error-"),
  );
  const installation = join(stage, "app");
  await mkdir(installation);
  await writeFile(join(installation, "data"), "blocked by file");
  const app = fakeApp();
  assert.throws(
    () => configureDataPaths(app, options(installation)),
    /无法写入管理端数据目录/,
  );
  assert.deepEqual(app.paths, {});
  assert.deepEqual(await readdir(installation), ["data"]);
  const partial = join(stage, "partial");
  await mkdir(join(partial, "data"), { recursive: true });
  await writeFile(join(partial, "data", "logs"), "blocked logs");
  const partialApp = fakeApp();
  assert.throws(
    () => configureDataPaths(partialApp, options(partial)),
    /无法写入管理端数据目录/,
  );
  assert.deepEqual(partialApp.paths, {});
});

test("uninstaller manifest owns only clean payload files and refuses bundled runtime data", async () => {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-package-files-"),
  );
  const payload = join(stage, "payload");
  await mkdir(join(payload, "resources", "runtime"), { recursive: true });
  await writeFile(join(payload, "app.exe"), "synthetic");
  await writeFile(
    join(payload, "resources", "runtime", "core.exe"),
    "synthetic",
  );
  const manifest = await programFilesManifest(payload);
  assert.deepEqual(manifest.files, ["app.exe", "resources\\runtime\\core.exe"]);
  const withInstallerHelper = await programFilesManifest(payload, [
    "resources\\elevate.exe",
  ]);
  assert(withInstallerHelper.files.includes("resources\\elevate.exe"));
  await assert.rejects(
    programFilesManifest(payload, ["..\\data\\wallet.json"]),
    /Invalid installer-owned/,
  );
  // User-created files after installation cannot enter the build-time allowlist.
  await mkdir(join(payload, "data"));
  await writeFile(
    join(payload, "data", "wallet.json"),
    "synthetic encrypted file",
  );
  await writeFile(join(payload, "notes.txt"), "user file");
  assert(!manifest.files.includes("notes.txt"));
  assert(!manifest.source.includes("data\\wallet.json"));
  assert(!manifest.source.includes("RMDir /r"));
  assert(
    manifest.source.includes(
      'GetTempFileName $superfastTransaction "$INSTDIR"',
    ),
  );
  assert(!manifest.source.includes("Call un.restoreFiles"));
  const install = installManifest(manifest);
  assert(install.includes(manifest.hashes["app.exe"]));
  assert(install.indexOf("HashFile") < install.indexOf('Rename "$INSTDIR'));
  assert(install.includes("superfastDeployFailed:"));
  assert(install.includes("superfastRestoreFailed:"));
  assert(!install.includes("RMDir /r"));
  await assert.rejects(programFilesManifest(payload), /Runtime data/);
});
