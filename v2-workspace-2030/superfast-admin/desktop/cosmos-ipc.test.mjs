import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
test("Cosmos initialization IPC binds writes to a native selection, validates sender and serializes mutations", async (t) => {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-ipc-"),
  );
  await mkdir(resolve(stage, "config"));
  await writeFile(resolve(stage, "config/config.toml"), 'moniker = "fixture"');
  const handlers = new Map(),
    calls = [],
    errors = [];
  let window,
    finish,
    confirmation = 0,
    owned = false;
  const app = Object.assign(new EventEmitter(), {
    isPackaged: false,
    setName() {},
    setAppUserModelId() {},
    requestSingleInstanceLock: () => true,
    whenReady: async () => {},
    getVersion: () => "test",
    quit() {},
    exit: (code) => errors.push(code),
  });
  class Window extends EventEmitter {
    constructor() {
      super();
      window = this;
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: "" },
        setWindowOpenHandler() {},
        session: {
          setPermissionRequestHandler() {},
          setPermissionCheckHandler() {},
        },
      });
    }
    async loadFile(page) {
      this.webContents.mainFrame.url = pathToFileURL(page).href;
    }
    show() {}
  }
  class Manager {
    node(id) {
      assert.equal(id, "node");
      return { name: "现有节点", home: stage };
    }
    controller(id) {
      assert.equal(id, "node");
      return { owned };
    }
    async renameNode(id, name) {
      calls.push({ rename: id, name });
    }
    async removeNode(id) {
      calls.push({ remove: id });
    }
    async load() {}
    async snapshot() {
      return { nodes: [], networks: [] };
    }
    async createNetwork(parent, value) {
      calls.push({ parent, name: value.name });
      return new Promise((resolve) => {
        finish = resolve;
      });
    }
    async stopAll() {}
  }
  globalThis.__cosmosIpc = {
    app,
    BrowserWindow: Window,
    Menu: { setApplicationMenu() {} },
    dialog: {
      showErrorBox: (...args) => errors.push(args),
      showOpenDialog: async () => ({ canceled: false, filePaths: [stage] }),
      showMessageBox: async (_, options) => {
        assert.match(options.detail, /保留/);
        return { response: confirmation };
      },
    },
    shell: { openPath: async () => "" },
    safeStorage: { isEncryptionAvailable: () => false },
    powerMonitor: new EventEmitter(),
    spawn: (exe, args, options) => {
      assert.match(exe, /notepad\.exe$/);
      assert.equal(options.shell, false);
      calls.push({ editor: args[0] });
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => child.emit("spawn"));
      return child;
    },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
    NodeManager: Manager,
    configureDataPaths: () => ({
      dataDirectory: stage,
      installationDirectory: stage,
    }),
  };
  const mainURL = new URL("./cosmos/main.mjs", import.meta.url).href;
  const mock = (names) => ({
    url:
      "data:text/javascript," +
      encodeURIComponent(`export const {${names}}=globalThis.__cosmosIpc;`),
    shortCircuit: true,
  });
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "electron")
        return mock(
          "app,BrowserWindow,Menu,dialog,shell,ipcMain,safeStorage,powerMonitor",
        );
      if (context.parentURL === mainURL && specifier === "../data-paths.mjs")
        return mock("configureDataPaths");
      if (context.parentURL === mainURL && specifier === "./manager.mjs")
        return mock("NodeManager");
      if (context.parentURL === mainURL && specifier === "node:child_process")
        return mock("spawn");
      return next(specifier, context);
    },
  });
  t.after(() => {
    hook.deregister();
    delete globalThis.__cosmosIpc;
  });
  await import(mainURL);
  for (let i = 0; i < 100 && !window?.webContents.mainFrame.url; i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(errors, []);
  const event = {
    sender: window.webContents,
    senderFrame: window.webContents.mainFrame,
  };
  const invoke = (name, value) => handlers.get("cosmos:" + name)(event, value);
  const initialAppearance = await invoke("appearance-get");
  assert.equal(initialAppearance.appearance.preset, "graphite");
  await assert.rejects(
    invoke("appearance-save", initialAppearance.appearance),
    /解锁/,
  );
  await assert.rejects(invoke("status"), /解锁/);
  const draft = await invoke("auth-begin", {
    name: "临时验收钱包",
    count: 12,
    password: "testonlypassword",
  });
  await invoke("auth-confirm", {
    token: draft.token,
    answers: draft.indices.map((i) => draft.words[i]),
  });
  draft.words = [];
  const lightAppearance = {
    preset: "soft-light",
    background: "#e4e7dc",
    surface: "#f2f2e9",
    text: "#303832",
    accent: "#365d43",
  };
  assert.deepEqual(
    (await invoke("appearance-save", lightAppearance)).appearance,
    lightAppearance,
  );
  assert.deepEqual(
    (await invoke("appearance-get")).appearance,
    lightAppearance,
  );
  await assert.rejects(
    handlers.get("cosmos:create-network")({ ...event, sender: {} }, {}),
    /窗口来源/,
  );
  await assert.rejects(
    invoke("open-config", { id: "node", kind: "../node_key.json" }),
    /配置文件/,
  );
  await invoke("open-config", { id: "node", kind: "node" });
  assert.equal(calls.at(-1).editor, resolve(stage, "config/config.toml"));
  await assert.rejects(
    invoke("create-network", {
      parent: "F:\\other",
      locationToken: "invented",
    }),
    /保存位置/,
  );
  const location = await invoke("pick-location");
  const payload = {
    name: "组网",
    locationToken: location.token,
    password: "temporary-value",
  };
  const pending = invoke("create-network", payload);
  await new Promise((r) => setImmediate(r));
  assert.equal((await invoke("status")).busy, true);
  await assert.rejects(invoke("pick-location"), /上一项/);
  assert.equal(calls.find((c) => c.parent)?.parent, stage);
  finish("network-id");
  assert.equal(await pending, "network-id");
  assert.equal(payload.password, "");
  assert.equal((await invoke("status")).busy, false);
  assert.equal(await invoke("remove-node", "node"), false);
  assert.ok(!calls.some((c) => c.remove));
  owned = true;
  await assert.rejects(invoke("remove-node", "node"), /停止/);
  owned = false;
  confirmation = 1;
  assert.equal(await invoke("remove-node", "node"), true);
  assert.equal(calls.at(-1).remove, "node");
  await assert.rejects(
    handlers.get("cosmos:rename-node")(
      { ...event, sender: {} },
      { id: "node", name: "bad" },
    ),
    /窗口来源/,
  );
  globalThis.__cosmosIpc.powerMonitor.emit("lock-screen");
  assert.equal((await invoke("auth-status")).locked, true);
  await assert.rejects(invoke("status"), /解锁/);
});
