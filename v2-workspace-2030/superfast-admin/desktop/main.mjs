import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  dialog,
  shell,
  nativeImage,
  clipboard,
} from "electron";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, writeFile, rename, mkdir, stat } from "node:fs/promises";
import { totalmem, platform, arch } from "node:os";
import { createAdminServer } from "../server/app.mjs";
import { Processes } from "../server/processes.mjs";
import { ProfileStore } from "./profiles.mjs";
import { NodeLauncher } from "./network.mjs";
import { WalletVault } from "./wallets.mjs";
import { GenesisNetworks } from "./genesis.mjs";
import { BootstrapNetworks } from "./bootstrap.mjs";
import { trustedSender, validateSettings, loginItemPath } from "./policy.mjs";
import { configureDataPaths } from "./data-paths.mjs";
import { installLifecycle } from "./lifecycle.mjs";
import { listenLoopback } from "../server/ports.mjs";
import { runtimeExecutable, defaultPreferences } from "./platform.mjs";
import { configureLogin } from "./login.mjs";
import { RewardClaims } from "./reward-claims.mjs";
import { NativeWallet } from "./native-wallet.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const smoke = process.argv.includes("--desktop-smoke");
const verify = process.argv.includes("--verify-startup");
const testing = smoke || verify;
const smokeRoot = process.env.SUPERFAST_DESKTOP_SMOKE_ROOT;
app.setName("superfast Node");
let dataPaths;
try {
  if (testing && !smokeRoot)
    throw new Error("smoke requires an isolated stage output directory");
  dataPaths = configureDataPaths(app, {
    packaged: app.isPackaged,
    executable: process.execPath,
    portableExecutable: process.env.PORTABLE_EXECUTABLE_FILE,
    appImageExecutable:
      process.platform === "linux" ? process.env.APPIMAGE : undefined,
    developmentDirectory: resolve(directory, ".."),
    smokeRoot: testing ? smokeRoot : undefined,
  });
} catch (error) {
  if (!testing) dialog.showErrorBox("superfast Node 无法启动", error.message);
  else console.error(error.message);
  app.exit(1);
}
if (dataPaths && !app.requestSingleInstanceLock()) app.quit();
else if (dataPaths)
  void boot().catch((error) => {
    if (!testing) dialog.showErrorBox("superfast Node 无法启动", error.message);
    else console.error(error.message);
    app.exit(1);
  });

async function boot() {
  await app.whenReady();
  const root = app.getPath("userData");
  const executable = app.isPackaged
    ? join(process.resourcesPath, "runtime", runtimeExecutable())
    : join(
        directory,
        process.platform === "win32"
          ? "../.local/desktop/bin"
          : `../.local/desktop/linux-${process.arch}/runtime`,
        runtimeExecutable(),
      );
  const store = new ProfileStore(root, executable);
  const nodes = await store.load();
  const wallets = new WalletVault(root);
  const rewardClaims = new RewardClaims(store, wallets);
  const nativeWallet = new NativeWallet(root, store, wallets);
  let preferences = defaultPreferences();
  try {
    preferences = validateSettings(
      JSON.parse(await readFile(join(root, "settings.json"), "utf8")),
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const processes = new Processes({ managed: true });
  const genesis = new GenesisNetworks(store, wallets, processes);
  await genesis.load();
  const bootstrap = new BootstrapNetworks(store, wallets, processes);
  await bootstrap.load();
  if (bootstrap.records.length) await bootstrap.saveNodes();
  const launcher = new NodeLauncher(
    store,
    processes,
    app.isPackaged
      ? join(process.resourcesPath, "network/default-network.json")
      : join(directory, "../.local/desktop/network/default-network.json"),
  );
  let shutdownRequested = false;
  const service = createAdminServer(nodes, {
    processes,
    beforeControl: () => {
      if (shutdownRequested || store.pending)
        throw new Error("正在准备节点或安全关闭，请稍候");
    },
  });
  await listenLoopback(service.server);
  const origin = `http://127.0.0.1:${service.server.address().port}`;
  const icon = join(directory, "../dist/brand.png");
  const window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    show: false,
    title: "superfast Node",
    icon,
    backgroundColor: "#efefef",
    ...(process.platform === "win32"
      ? {
          titleBarStyle: "hidden",
          titleBarOverlay: {
            color: "#f7f7f8",
            symbolColor: "#2c3139",
            height: 52,
          },
        }
      : {}),
    webPreferences: {
      preload: join(directory, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      offscreen: testing,
    },
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  const show = () => {
    window.show();
    window.restore();
    window.focus();
  };
  app.on("second-instance", show);
  let tray;
  if (!testing) {
    try {
      tray = new Tray(
        nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }),
      );
      tray.setToolTip("superfast Node");
      tray.on("double-click", show);
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "打开控制面板", click: show },
          { type: "separator" },
          { label: "退出并安全停止节点", click: () => app.quit() },
        ]),
      );
    } catch (error) {
      if (process.platform !== "linux") throw error;
      tray = undefined;
    }
  }
  const lifecycle = installLifecycle({
    app,
    window,
    close: async () => {
      shutdownRequested = true;
      await rewardClaims.close();
      await nativeWallet.close();
      while (store.pending)
        await new Promise((resolve) => setTimeout(resolve, 50));
      await service.close();
    },
    finish: () => tray?.destroy(),
    report: (error) => dialog.showErrorBox("节点仍在关闭", error.message),
    closeToTray: () => !testing && Boolean(tray) && preferences.closeToTray,
  });
  if (process.platform === "linux")
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => app.quit());
  const handle = (name, fn) =>
    ipcMain.handle(`desktop:${name}`, async (event, ...args) => {
      trustedSender(event, window, origin);
      if (shutdownRequested || lifecycle.isClosing())
        throw new Error("管理端正在安全关闭，请稍候");
      return fn(...args);
    });
  let choosingLedger;
  const chooseLedgerDirectory = () => {
    if (choosingLedger) return choosingLedger;
    choosingLedger = (async () => {
      const selected = await dialog.showOpenDialog(window, {
        title: "选择账本保存位置",
        defaultPath: store.ledgerDirectory,
        properties: ["openDirectory", "createDirectory"],
      });
      if (selected.canceled) return { canceled: true };
      return store.selectLedgerDirectory(selected.filePaths[0]);
    })().finally(() => {
      choosingLedger = undefined;
    });
    return choosingLedger;
  };
  handle("session", () => service.token);
  handle("info", async () => ({
    version: app.getVersion(),
    platform: platform(),
    arch: arch(),
    installationDirectory: dataPaths.installationDirectory,
    dataDirectory: root,
    walletDirectory: wallets.directory,
    ledgerDirectory: store.ledgerDirectory,
    hostMemoryBytes: totalmem(),
    packaged: app.isPackaged,
    defaultNetwork: await launcher.network(),
  }));
  handle("choose-ledger", chooseLedgerDirectory);
  handle("open-ledger", async (id) => {
    if (id !== undefined && typeof id !== "string")
      throw new Error("节点 ID 无效");
    const node = id ? store.nodes.find((entry) => entry.id === id) : undefined;
    if (id && !node) throw new Error("未知节点");
    const path = node?.dataDirectory || store.ledgerDirectory;
    if (!path) throw new Error("请先选择账本保存位置");
    if (!(await stat(path)).isDirectory())
      throw new Error("账本目录尚未创建或不可用");
    return shell.openPath(path);
  });
  handle("run-node", async () => {
    if (store.pending) throw new Error("正在准备节点或创世配置，请稍候");
    if (
      !store.nodes.length &&
      (await launcher.network()).available &&
      !store.ledgerDirectory
    ) {
      if ((await chooseLedgerDirectory()).canceled) return { canceled: true };
    }
    return launcher.run();
  });
  handle("wallets", () => wallets.list());
  handle("wallet-snapshot", (input) => nativeWallet.snapshot(input));
  handle("wallet-receive", (input) => nativeWallet.receive(input));
  handle("copy-wallet-receive", async (input) => {
    clipboard.writeText((await nativeWallet.receive(input)).uri);
    return { copied: true };
  });
  handle("wallet-quote", (input) => nativeWallet.quote(input));
  handle("wallet-send", (input) => nativeWallet.send(input));
  handle("wallet-cancel", (id) => nativeWallet.cancel(id));
  handle("wallet-history", (input) => nativeWallet.history(input));
  handle("reward-quote", (input) => rewardClaims.quote(input));
  handle("claim-rewards", (input) => rewardClaims.claim(input));
  handle("genesis-networks", () => genesis.list());
  handle("bootstrap-networks", () => bootstrap.list());
  handle("create-bootstrap", (input) => bootstrap.create(input));
  handle("join-bootstrap", (input) => bootstrap.join(input));
  handle("bootstrap-connection", (id, nodeID) =>
    bootstrap.connection(id, nodeID),
  );
  handle("register-bootstrap", (input) => bootstrap.register(input));
  handle("control-bootstrap", (input) => bootstrap.control(input));
  handle("resume-bootstrap", (id) => bootstrap.resume(id));
  handle("export-bootstrap", async (id) => {
    const raw = await bootstrap.manifest(id);
    const selected = await dialog.showSaveDialog(window, {
      title: "导出公开网络清单（本机网络）",
      defaultPath: `superfast-network-${id}.json`,
      filters: [{ name: "superfast 公开网络清单", extensions: ["json"] }],
    });
    if (selected.canceled) return { canceled: true };
    await writeFile(selected.filePath, raw, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    return { saved: true };
  });
  handle("prepare-genesis", (input) => genesis.prepare(input));
  handle("complete-genesis", (input) => genesis.complete(input));
  handle("control-genesis", (id, action) => genesis.control(id, action));
  handle("export-genesis", async (id) => {
    const raw = await genesis.manifest(id);
    const selected = await dialog.showSaveDialog(window, {
      title: "导出公开网络清单（本机网络）",
      defaultPath: `superfast-network-${id}.json`,
      filters: [{ name: "superfast 公开网络清单", extensions: ["json"] }],
    });
    if (selected.canceled) return { canceled: true };
    await writeFile(selected.filePath, raw, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    return { saved: true };
  });
  handle("copy-wallet-address", async (id, raw = false) => {
    if (typeof raw !== "boolean") throw new Error("地址格式选项无效");
    const wallet = await wallets.read(id);
    clipboard.writeText(raw ? wallet.publicKey : wallet.address);
    return { copied: true };
  });
  // Explicit user-requested secret display/restoration, main frame only. These
  // endpoints are not HTTP APIs and never write phrases to logs/diagnostics.
  handle("prepare-mnemonic-wallet", (input) => wallets.prepareMnemonic(input));
  handle("confirm-mnemonic-wallet", (input) => wallets.confirmMnemonic(input));
  handle("discard-mnemonic-wallet", (id) => wallets.discardDraft(id));
  handle("restore-mnemonic-wallet", (input) => wallets.restoreMnemonic(input));
  handle("reveal-wallet-mnemonic", (input) => wallets.revealMnemonic(input));
  window.webContents.once("destroyed", () => wallets.discardDraft());
  handle("import-wallet", async (password) => {
    if (typeof password !== "string" || password.length > 512)
      throw new Error("钱包密码无效");
    const selected = await dialog.showOpenDialog(window, {
      title: "导入加密钱包备份",
      properties: ["openFile"],
      filters: [{ name: "加密钱包备份", extensions: ["json"] }],
    });
    if (selected.canceled) return { canceled: true };
    return {
      wallet: await wallets.importFile(selected.filePaths[0], password),
    };
  });
  handle("export-wallet", async (id) => {
    const raw = await wallets.backup(id);
    const selected = await dialog.showSaveDialog(window, {
      title: "导出加密钱包备份",
      defaultPath: `superfast-wallet-${id}.json`,
      filters: [{ name: "加密钱包备份", extensions: ["json"] }],
    });
    if (selected.canceled) return { canceled: true };
    await writeFile(selected.filePath, raw, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    return { saved: true };
  });
  handle("settings", () => preferences);
  handle("update-settings", async (value) => {
    const next = validateSettings(value);
    const executable = loginItemPath(
      process.execPath,
      process.env.PORTABLE_EXECUTABLE_FILE,
      process.platform === "linux" ? process.env.APPIMAGE : undefined,
    );
    await configureLogin(app, { enabled: next.launchAtLogin, executable });
    try {
      await writeFile(join(root, "settings.tmp"), JSON.stringify(next), {
        mode: 0o600,
        flush: true,
      });
      await rename(join(root, "settings.tmp"), join(root, "settings.json"));
    } catch (error) {
      await configureLogin(app, {
        enabled: preferences.launchAtLogin,
        executable,
      }).catch(() => {});
      throw error;
    }
    preferences = next;
    return preferences;
  });
  handle("open-data", () => shell.openPath(root));
  handle("check-config", (id) => {
    if (typeof id !== "string") throw new Error("节点 ID 无效");
    return store.check(id);
  });
  handle("import", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "导入 superfast 网络配置",
      properties: ["openFile"],
      filters: [{ name: "superfast 网络 / 节点配置", extensions: ["json"] }],
    });
    if (selected.canceled) return { canceled: true };
    if (!store.ledgerDirectory && (await chooseLedgerDirectory()).canceled)
      return { canceled: true };
    return store.import(selected.filePaths[0]);
  });
  handle("diagnostics", async () => {
    const result = await dialog.showSaveDialog(window, {
      title: "导出诊断摘要",
      defaultPath: "superfast-diagnostics.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled) return { canceled: true };
    const inventory = service
      .inventory()
      .map(({ id, name, rpc, process: state, chainID }) => ({
        id,
        name,
        rpc,
        chainID,
        state: state.state,
        owned: state.owned,
      }));
    await writeFile(
      result.filePath,
      JSON.stringify(
        {
          version: app.getVersion(),
          at: new Date().toISOString(),
          platform: platform(),
          arch: arch(),
          nodes: inventory,
        },
        null,
        2,
      ),
    );
    return { saved: true };
  });
  await window.loadURL(origin);
  if (verify) {
    if (service.inventory().length)
      throw new Error(
        "startup verification requires an empty isolated inventory",
      );
    await writeFile(
      join(root, "startup-verification.json"),
      JSON.stringify(
        {
          passed: true,
          version: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          packaged: app.isPackaged,
          pageLoaded: true,
          noNodesStarted: true,
          sandbox: window.webContents.getLastWebPreferences().sandbox,
          runtimeExecutable: executable,
          dataDirectory: root,
        },
        null,
        2,
      ),
    );
    app.quit();
  } else if (smoke) {
    await new Promise((resolve) => setTimeout(resolve, 1600));
    await mkdir(root, { recursive: true });
    const screenshot = await window.webContents.capturePage();
    await writeFile(join(root, "desktop-home.png"), screenshot.toPNG());
    const properties = await window.webContents.executeJavaScript(
      `({title:document.title,headings:[...document.querySelectorAll('h1,h2')].map(e=>e.textContent),body:document.body.innerText,nodeIntegration:typeof process !== 'undefined',url:location.origin})`,
    );
    if (
      !properties.body.includes("首页") ||
      properties.nodeIntegration ||
      service.inventory().length
    )
      throw new Error("desktop smoke invariant failed");
    await writeFile(
      join(root, "desktop-smoke.json"),
      JSON.stringify(
        {
          passed: true,
          ...properties,
          sessionTokenInBody: properties.body.includes(service.token),
        },
        null,
        2,
      ),
    );
    app.quit();
  } else show();
}
