import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  safeStorage,
  powerMonitor,
} from "electron";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, realpath, stat, writeFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { configureDataPaths } from "../data-paths.mjs";
import { installLifecycle } from "../lifecycle.mjs";
import { trustedSender } from "../policy.mjs";
import { NodeManager } from "./manager.mjs";
import { findNodeDirectories } from "./setup.mjs";
import { RemoteManager } from "./remote.mjs";
import { AppearanceStore } from "./appearance-store.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const title = "superfast Cosmos Node";
app.setName(title);
app.setAppUserModelId("network.superfast.cosmos.node");
const report = (error) => dialog.showErrorBox(title, error.message);
try {
  const paths = configureDataPaths(app, {
    packaged: app.isPackaged,
    executable: process.execPath,
    portableExecutable: process.env.PORTABLE_EXECUTABLE_FILE,
    dataScope: "cosmos",
    developmentDirectory: resolve(directory, "../../.local/cosmos"),
  });
  if (app.requestSingleInstanceLock())
    void boot(paths).catch((error) => {
      report(error);
      app.exit(1);
    });
  else app.quit();
} catch (error) {
  report(error);
  app.exit(1);
}
async function boot(paths) {
  await app.whenReady();
  const executable = app.isPackaged
    ? join(process.resourcesPath, "runtime/superfastd.exe")
    : resolve(directory, "../../../super-fast-cosmos/bin/superfastd.exe");
  const manager = new NodeManager({
    executable,
    dataDirectory: paths.dataDirectory,
  });
  await manager.load();
  const appearance = new AppearanceStore(paths.dataDirectory);
  await appearance.load();
  const { CosmosWallets, Governance, WalletTransactions, GenesisWorkflows } = await import(
    app.isPackaged
      ? pathToFileURL(join(process.resourcesPath, "runtime/wallet-runtime.mjs"))
          .href
      : "./wallet-runtime.mjs"
  );
  const wallets = new CosmosWallets(paths.dataDirectory);
  await wallets.load();
  const governance = new Governance({
    manager,
    wallets,
    dataDirectory: paths.dataDirectory,
  });
  await governance.load();
  const transactions = new WalletTransactions({
    governance,
    wallets,
    dataDirectory: paths.dataDirectory,
  });
  await transactions.load();
  const genesisWorkflows = new GenesisWorkflows({ manager, wallets, dataDirectory: paths.dataDirectory });
  await genesisWorkflows.load();
  const require = createRequire(import.meta.url);
  const { Client } = require(
    app.isPackaged ? join(process.resourcesPath, "runtime/ssh2") : "ssh2",
  );
  const remote = new RemoteManager({
    dataDirectory: paths.dataDirectory,
    linuxExecutable: app.isPackaged
      ? join(process.resourcesPath, "runtime/superfastd-linux")
      : resolve(directory, "../../.local/cosmos-linux/superfastd"),
    Client,
    encrypt(password) {
      if (!safeStorage.isEncryptionAvailable())
        throw new Error("系统加密不可用，请取消记住密码后重试。");
      return safeStorage.encryptString(password).toString("base64");
    },
    decrypt(bytes) {
      try {
        return safeStorage.decryptString(Buffer.from(bytes, "base64"));
      } catch {
        throw new Error("保存的密码无法解密，请重新输入。");
      }
    },
    source: (id) => manager.deploymentSource(id),
    async confirmHost(server) {
      const result = await dialog.showMessageBox(window, {
        type: "question",
        title: "确认服务器身份",
        message: `首次连接 ${server.name}（${server.host}:${server.port}）`,
        detail: `服务器 SSH 指纹：\n${server.fingerprint}\n请与服务器提供的指纹核对。确认后会固定此指纹，后续变化将拒绝连接。`,
        buttons: ["取消", "信任并连接"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return result.response === 1;
    },
  });
  await remote.load();
  const page = join(directory, "index.html"),
    pageURL = pathToFileURL(page);
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 760,
    minHeight: 620,
    title,
    icon: join(directory, "../../public/brand.png"),
    show: false,
    backgroundColor: appearance.value.background,
    webPreferences: {
      preload: join(directory, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const name of ["will-navigate", "will-redirect", "will-attach-webview"])
    window.webContents.on(name, (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_, __, reply) =>
    reply(false),
  );
  window.webContents.session.setPermissionCheckHandler(() => false);
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
  let pending;
  const lifecycle = installLifecycle({
    app,
    window,
    report,
    finish() {},
    closeToTray: () => false,
    async close() {
      await pending?.catch(() => {});
      await manager.stopAll();
      remote.close();
      wallets.lock();
    },
  });
  function handle(name, operation, mutating = false) {
    ipcMain.handle("cosmos:" + name, async (event, value) => {
      trustedSender(event, window, pageURL.origin);
      if (event.senderFrame.url !== pageURL.href)
        throw new Error("不允许的页面来源");
      if (
        ![
          "profile",
          "auth-status",
          "auth-begin",
          "auth-confirm",
          "auth-restore",
          "auth-unlock",
          "auth-cancel",
          "appearance-get",
        ].includes(name)
      )
        wallets.requireUnlocked();
      if (!mutating) return operation(value);
      if (pending || lifecycle.isClosing())
        throw new Error("上一项操作尚未完成，请稍候。");
      pending = Promise.resolve().then(() => operation(value));
      try {
        return await pending;
      } finally {
        pending = undefined;
      }
    });
  }
  function lockWallets() {
    wallets.lock();
    remote.close();
    window.webContents.send?.("cosmos:locked");
  }
  powerMonitor?.on("lock-screen", lockWallets);
  powerMonitor?.on("suspend", lockWallets);
  window.webContents.on(
    "did-start-navigation",
    (_e, _url, _inPlace, isMainFrame) => {
      if (isMainFrame) lockWallets();
    },
  );
  handle("auth-status", () => wallets.status());
  handle("appearance-get", () => appearance.get());
  handle("appearance-save", (value) => appearance.save(value), true);
  handle(
    "auth-begin",
    async (v) => {
      try {
        return await wallets.begin(v);
      } finally {
        if (v) v.password = "";
      }
    },
    true,
  );
  handle(
    "auth-confirm",
    async (v) => {
      try {
        return await wallets.confirm(v);
      } finally {
        if (v) v.answers = [];
      }
    },
    true,
  );
  handle("auth-cancel", () => wallets.cancel(), true);
  handle(
    "auth-restore",
    async (v) => {
      try {
        return await wallets.restore(v);
      } finally {
        if (v) {
          v.password = "";
          v.words = "";
        }
      }
    },
    true,
  );
  handle(
    "auth-unlock",
    async (v) => {
      try {
        return await wallets.unlock(v?.password);
      } finally {
        if (v) v.password = "";
      }
    },
    true,
  );
  handle("auth-lock", () => {
    lockWallets();
    return wallets.status();
  });
  handle("wallet-select", (id) => wallets.select(id), true);
  handle(
    "wallet-backup",
    async (v) => {
      try {
        return await wallets.backup(v.id, v.password);
      } finally {
        if (v) v.password = "";
      }
    },
    true,
  );
  handle(
    "wallet-password",
    async (v) => {
      try {
        await wallets.changePassword(v.oldPassword, v.newPassword);
      } finally {
        if (v) {
          v.oldPassword = "";
          v.newPassword = "";
        }
      }
    },
    true,
  );
  handle("governance-state", (id) => governance.overview(id));
  handle("wallet-overview", (v) => transactions.overview(v));
  handle("wallet-history", (v) => transactions.history(v));
  handle("wallet-prepare", (v) => transactions.prepare(v), true);
  handle(
    "wallet-submit",
    async (v) => {
      try {
        return await transactions.submit(v);
      } finally {
        if (v) v.password = "";
      }
    },
    true,
  );
  handle("wallet-receipt", (id) => transactions.receipt(id), true);
  handle("wallet-archive", (id) => transactions.archive(id), true);
  handle("governance-prepare", (v) => governance.prepare(v), true);
  handle("governance-draft", (v) => governance.saveDraft(v), true);
  handle("governance-member-note", (v) => governance.saveMemberNote(v), true);
  handle("governance-archive", (id) => governance.archive(id), true);
  handle(
    "governance-history-export",
    async (id) => {
      const history = await governance.historyExport(id);
      const result = await dialog.showSaveDialog(window, {
        title: "导出公开治理记录",
        defaultPath: `${history.chainId}-governance-history.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!result.canceled)
        await writeFile(
          result.filePath,
          JSON.stringify(history, null, 2),
          "utf8",
        );
      return !result.canceled;
    },
    true,
  );
  handle(
    "governance-sign",
    async (v) => {
      try {
        return await governance.sign(v.id, v.password);
      } finally {
        if (v) v.password = "";
      }
    },
    true,
  );
  handle(
    "governance-export",
    async (id) => {
      const packet = governance.export(id),
        result = await dialog.showSaveDialog(window, {
          title: "导出治理签名文件（不含私钥）",
          defaultPath: `superfast-governance-${packet.id}.json`,
          filters: [{ name: "公开签名包", extensions: ["json"] }],
        });
      if (result.canceled) return false;
      wallets.requireUnlocked();
      await writeFile(result.filePath, JSON.stringify(packet, null, 2));
      return true;
    },
    true,
  );
  handle(
    "governance-import",
    async (id) => {
      const result = await dialog.showOpenDialog(window, {
        title: "导入已签名的治理文件",
        properties: ["openFile"],
        filters: [{ name: "公开签名包", extensions: ["json"] }],
      });
      if (result.canceled) return null;
      if ((await stat(result.filePaths[0])).size > 100000)
        throw new Error("签名文件过大。");
      return governance.import(
        id,
        JSON.parse(await readFile(result.filePaths[0], "utf8")),
      );
    },
    true,
  );
  handle(
    "governance-receive",
    async (nodeId) => {
      const result = await dialog.showOpenDialog(window, {
        title: "导入其他成员发来的待签治理交易",
        properties: ["openFile"],
        filters: [{ name: "公开签名包", extensions: ["json"] }],
      });
      if (result.canceled) return null;
      if ((await stat(result.filePaths[0])).size > 100000)
        throw new Error("签名文件过大。");
      return governance.receive(
        nodeId,
        JSON.parse(await readFile(result.filePaths[0], "utf8")),
      );
    },
    true,
  );
  handle(
    "governance-submit",
    async (id) => {
      const p = governance.view(governance.record(id));
      const r = await dialog.showMessageBox(window, {
        type: "question",
        title: "确认提交治理交易",
        message: "核对操作内容后提交链上交易？",
        detail: `网络：${p.chainId}\n操作：${p.action}\n${JSON.stringify(p.intent || p.payload || { fund: p.fund, recipient: p.recipient, amount: p.amount, governors: p.governors, threshold: p.threshold }, null, 2)}\n手续费：0.001 SFAST\n支付者：${p.signers[0].address}\n交易确认后才会生效。`,
        buttons: ["取消", "确认提交"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (r.response !== 1) return null;
      return governance.submit(id);
    },
    true,
  );
  handle("governance-receipt", (id) => governance.receipt(id), true);
  handle("delete-preview", (id) => manager.deletionPreview(id));
  handle(
    "delete-node",
    async (value) => {
      try {
        if (value?.mode === "data") await wallets.checkPassword(value.password);
        wallets.requireUnlocked();
        await manager.deleteNode(value, (n) => governance.verifyRetired(n));
        return true;
      } finally {
        if (value) value.password = "";
      }
    },
    true,
  );
  handle("status", async () => ({
    ...(await manager.snapshot()),
    genesisDrafts: genesisWorkflows.list(),
    busy: Boolean(pending),
  }));
  handle("profile", () => ({
    version: app.getVersion(),
    distribution: process.env.PORTABLE_EXECUTABLE_FILE
      ? "Windows 便携版"
      : app.isPackaged
        ? "Windows 安装版"
        : "开发模式",
    dataDirectory: paths.dataDirectory,
  }));
  handle("remote-status", () => remote.snapshot());
  handle("remote-inventory", (id) => remote.inventory(id));
  handle("remote-logs", (id) => remote.logs(id));
  handle("remote-delete-preview", (id) => remote.deletionPreview(id));
  handle(
    "remote-delete",
    async (value) => {
      try {
        if (value?.mode === "data") await wallets.checkPassword(value.password);
        wallets.requireUnlocked();
        await remote.deleteContainer(value);
      } finally {
        if (value) value.password = "";
      }
    },
    true,
  );
  for (const [name, fn] of [
    ["remote-add", "addServer"],
    ["remote-connect", "reconnect"],
  ])
    handle(
      name,
      async (value) => {
        try {
          return await remote[fn](value);
        } finally {
          if (value) value.password = "";
        }
      },
      true,
    );
  handle("remote-reserve", (value) => remote.reserve(value), true);
  handle("remote-deploy", (value) => remote.deploy(value), true);
  handle("remote-action", (value) => remote.action(value), true);
  handle(
    "save-log-settings",
    (value) => manager.saveLogSettings(value?.id, value?.settings),
    true,
  );
  handle(
    "open-config",
    async (value) => {
      const files = {
        node: "config.toml",
        app: "app.toml",
        client: "client.toml",
      };
      if (!Object.hasOwn(files, value?.kind))
        throw new Error("请选择节点、应用或客户端配置文件。");
      const file = join(
        manager.node(value.id).home,
        "config",
        files[value.kind],
      );
      if (!(await stat(file).catch(() => undefined))?.isFile())
        throw new Error("配置文件不存在，请检查节点目录。");
      const canonical = await realpath(file);
      if (
        canonical.toLowerCase() !==
        join(
          await realpath(manager.node(value.id).home),
          "config",
          files[value.kind],
        ).toLowerCase()
      )
        throw new Error("配置文件不能是指向其他位置的链接。");
      await new Promise((resolve, reject) => {
        const child = spawn(
          join(process.env.SystemRoot || "C:\\Windows", "System32/notepad.exe"),
          [file],
          { shell: false, stdio: "ignore", detached: true },
        );
        child.once("spawn", () => {
          child.unref();
          resolve();
        });
        child.once("error", () =>
          reject(new Error("无法打开记事本，请检查系统文本编辑器。")),
        );
      });
    },
    true,
  );
  for (const action of ["start", "stop", "restart"])
    handle(action, (id) => manager.action(id, action), true);
  handle("start-all", (id) => manager.startAll(id), true);
  handle("stop-all", (id) => manager.stopAll(id), true);
  handle("start-node-group", (value) => manager.startNodeGroup(value), true);
  handle("stop-node-group", (value) => manager.stopNodeGroup(value), true);
  handle(
    "rename-node",
    (value) => manager.renameNode(value?.id, value?.name),
    true,
  );
  handle(
    "remove-node",
    async (id) => {
      const node = manager.node(id);
      if (manager.controller(id).owned)
        throw new Error("请先安全停止此节点，再从列表移除。");
      const result = await dialog.showMessageBox(window, {
        type: "question",
        title: "从管理列表移除",
        message: `移除「${node.name}」的管理记录？`,
        detail:
          "节点目录、账本和身份文件都会保留。外部运行的进程也不会停止，之后可重新导入。",
        buttons: ["取消", "移除记录"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (result.response !== 1) return false;
      await manager.removeNode(id);
      return true;
    },
    true,
  );
  handle(
    "save-ports",
    (value) => manager.savePorts(value?.id, value?.ports, value?.rest),
    true,
  );
  let importChoices = new Map(),
    location;
  handle(
    "choose",
    async () => {
      const result = await dialog.showOpenDialog(window, {
        title: "导入已有节点：可选择节点目录或其上级文件夹",
        properties: ["openDirectory"],
      });
      if (result.canceled) return { kind: "cancelled" };
      importChoices.clear();
      const selected = result.filePaths[0];
      const nodes = await findNodeDirectories(selected);
      if (!nodes.length) {
        location = { token: randomUUID(), path: selected };
        return { kind: "missing", location };
      }
      if (nodes.length === 1)
        return {
          kind: "imported",
          count: await manager.importHomes(nodes.map((n) => n.home)),
        };
      const candidates = nodes.map((node) => {
        const token = randomUUID();
        importChoices.set(token, node.home);
        return { ...node, token };
      });
      return { kind: "candidates", candidates };
    },
    true,
  );
  handle(
    "import-selected",
    async (tokens) => {
      if (
        !Array.isArray(tokens) ||
        !tokens.length ||
        tokens.length > 32 ||
        tokens.some((token) => !importChoices.has(token))
      )
        throw new Error("请选择本次扫描发现的节点。");
      const count = await manager.importHomes(
        tokens.map((token) => importChoices.get(token)),
      );
      importChoices.clear();
      return count;
    },
    true,
  );
  handle(
    "pick-location",
    async () => {
      const result = await dialog.showOpenDialog(window, {
        title: "选择保存位置：面板会在这里新建独立文件夹",
        defaultPath: paths.installationDirectory,
        properties: ["openDirectory", "createDirectory"],
      });
      if (result.canceled) return null;
      location = { token: randomUUID(), path: result.filePaths[0] };
      return location;
    },
    true,
  );
  function parentFor(value) {
    if (!location || value?.locationToken !== location.token)
      throw new Error("请先选择保存位置。");
    return location.path;
  }
  handle(
    "create-network",
    async (value) => {
      // Kept for older test fixtures and saved renderer code. The visible
      // creator always supplies networkType and uses genesis-begin instead.
      if (value?.networkType) throw new Error("请使用可恢复的创世签名流程。");
      const parent = parentFor(value);
      try { return await manager.createNetwork(parent, value); }
      finally { if (value) value.password = ""; }
    },
    true,
  );
  handle("genesis-drafts", () => genesisWorkflows.list());
  handle("genesis-begin", (value) => genesisWorkflows.begin(parentFor(value), value), true);
  handle("genesis-sign-local", async (value) => {
    try { return await genesisWorkflows.sign(value); }
    finally { if (value) value.password = ""; }
  }, true);
  handle("genesis-export", async (value) => {
    const packet = genesisWorkflows.export(value);
    const result = await dialog.showSaveDialog(window, {
      title: "导出验证者外部签名包（不含私钥）",
      defaultPath: `superfast-validator-${Number(value.index) + 1}-signature.json`,
      filters: [{ name: "公开签名包", extensions: ["json"] }],
    });
    if (result.canceled) return false;
    await writeFile(result.filePath, JSON.stringify(packet, null, 2) + "\n", { flag: "wx" });
    return true;
  }, true);
  handle("genesis-import", async (value) => {
    const result = await dialog.showOpenDialog(window, {
      title: "导入已签名的验证者创世包",
      filters: [{ name: "公开签名包", extensions: ["json"] }],
      properties: ["openFile"],
    });
    if (result.canceled) return false;
    const raw = await readFile(result.filePaths[0], "utf8");
    if (raw.length > 20_000_000) throw new Error("签名包过大。");
    return genesisWorkflows.import({ id: value.id, index: value.index, value: JSON.parse(raw) });
  }, true);
  handle("genesis-finish", (id) => genesisWorkflows.finish(id), true);
  handle("genesis-cancel", (id) => genesisWorkflows.cancel(id), true);
  handle(
    "create-nodes",
    (value) => manager.createNodes(parentFor(value), value),
    true,
  );
  handle(
    "clone-node",
    (value) => manager.cloneNode(parentFor(value), value),
    true,
  );
  handle(
    "import-network",
    async () => {
      const result = await dialog.showOpenDialog(window, {
        title: "导入网络公开配置",
        filters: [{ name: "superfast 网络配置", extensions: ["json"] }],
        properties: ["openFile"],
      });
      if (result.canceled) return null;
      return manager.importBundle(result.filePaths[0]);
    },
    true,
  );
  handle(
    "export-network",
    async (id) => {
      const bundle = await manager.bundle(id);
      const result = await dialog.showSaveDialog(window, {
        title: "导出网络公开配置（不含私钥）",
        defaultPath: "superfast-network.json",
        filters: [{ name: "网络配置", extensions: ["json"] }],
      });
      if (result.canceled) return false;
      await writeFile(result.filePath, JSON.stringify(bundle, null, 2) + "\n");
      return true;
    },
    true,
  );
  handle(
    "open-folder",
    async (value) => {
      const target =
        value?.kind === "panel"
          ? paths.dataDirectory
          : value?.kind === "node"
            ? manager.node(value.id).home
            : value?.kind === "logs"
              ? manager.logOptions(value.id).directory
              : "";
      if (!target) throw new Error("目录不存在。");
      if (value?.kind === "logs") await mkdir(target, { recursive: true });
      if (!(await stat(target).catch(() => undefined))?.isDirectory())
        throw new Error("此目录已不存在，请检查存储位置。");
      if (await shell.openPath(target))
        throw new Error("目录无法打开，请检查访问权限。");
    },
    true,
  );
  await window.loadFile(page);
  window.show();
}
