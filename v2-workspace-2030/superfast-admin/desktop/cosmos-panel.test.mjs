import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
const html = await readFile(
  new URL("./cosmos/index.html", import.meta.url),
  "utf8",
);
const source = await readFile(
  new URL("./cosmos/panel.mjs", import.meta.url),
  "utf8",
);
const flush = () => new Promise((r) => setImmediate(r));
test("log policy drafts stay with each node, validate cap and apply while running", async (t) => {
  const p = await panel(t, [{ ...base("a"), owned: true }, base("b", 1)]);
  await p.click('[data-view="settings"]');
  await p.click("#tab-logging");
  p.input("log-fileMB", "20");
  p.input("log-totalMB", "10");
  assert.equal(p.$("save-logging").disabled, true);
  p.input("log-totalMB", "200");
  p.input("log-days", "14");
  await p.tick();
  assert.equal(p.$("log-days").value, "14");
  p.change("settings-node", "b");
  assert.equal(p.$("log-days").value, "7");
  p.change("settings-node", "a");
  assert.equal(p.$("log-days").value, "14");
  await p.click("#save-logging");
  assert.equal(p.calls.at(-1)[0], "log-settings");
  assert.equal(p.calls.at(-1)[1].id, "a");
  assert.equal(p.calls.at(-1)[1].settings.totalMB, 200);
  assert.equal(p.$("save-logging").disabled, true);
});
const base = (id, index = 0) => ({
  id,
  name: "节点 " + id,
  home: "F:\\nodes\\" + id,
  ports: {
    comet: 26657 + index * 10,
    p2p: 26656 + index * 10,
    grpc: 9090 + index * 10,
    evm: 8545 + index * 10,
  },
  role: "full",
  chainId: "superfast-local-123",
  owned: false,
  logs: "",
});
async function panel(t, nodes = []) {
  const dom = new JSDOM(html, { runScripts: "outside-only" }),
    w = dom.window;
  t.after(() => w.close());
  w.scrollTo = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  let tick;
  w.setInterval = (fn) => {
    tick = fn;
  };
  const defaultGroup = {
    key: "genesis:" + "a".repeat(64),
    name: "本地网络",
    kind: "本地开发网",
    chainId: "superfast-local-123",
    genesisSHA256: "a".repeat(64),
    verified: true,
    nodeIds: nodes.map((n) => n.id),
  };
  let data = {
    nodes,
    networks: [],
    nodeGroups: nodes.length ? [defaultGroup] : [],
    progress: "",
    busy: false,
  };
  const calls = [];
  const api = {
    profile: async () => ({
      version: "test",
      distribution: "Windows 安装版",
      dataDirectory: "F:\\app\\data\\cosmos",
    }),
    status: async () => data,
    choose: async () => ({ kind: "cancelled" }),
    pickLocation: async () => ({ token: "location", path: "F:\\new-data" }),
    start: async (id) => {
      calls.push(["start", id]);
      data.nodes = data.nodes.map((n) =>
        n.id === id ? { ...n, owned: true } : n,
      );
    },
    stop: async (id) => {
      calls.push(["stop", id]);
      data.nodes = data.nodes.map((n) =>
        n.id === id ? { ...n, owned: false } : n,
      );
    },
    restart: async (id) => calls.push(["restart", id]),
    startAll: async (id) => calls.push(["start-all", id]),
    stopAll: async (id) => calls.push(["stop-all", id]),
    startNodeGroup: async (scope) => calls.push(["start-group", scope]),
    stopNodeGroup: async (scope) => calls.push(["stop-group", scope]),
    savePorts: async (v) => {
      calls.push(["ports", v]);
      data.nodes = data.nodes.map((n) =>
        n.id === v.id ? { ...n, ports: v.ports } : n,
      );
    },
    saveLogSettings: async (v) => {
      calls.push(["log-settings", v]);
      data.nodes = data.nodes.map((n) =>
        n.id === v.id ? { ...n, logSettings: v.settings } : n,
      );
    },
    createNetwork: async (v) => calls.push(["network", { ...v }]),
    createNodes: async (v) => calls.push(["nodes", { ...v }]),
    openFolder: async (v) => calls.push(["folder", v]),
    openConfig: async (v) => calls.push(["config", v]),
    cloneNode: async (v) => calls.push(["clone", { ...v }]),
    importNetwork: async () => null,
    exportNetwork: async () => true,
    importSelected: async () => 1,
    renameNode: async ({ id, name }) => {
      calls.push(["rename", id, name]);
      data.nodes = data.nodes.map((n) => (n.id === id ? { ...n, name } : n));
    },
    removeNode: async (id) => {
      calls.push(["remove", id]);
      data.nodes = data.nodes.filter((n) => n.id !== id);
      return true;
    },
  };
  w.cosmos = api;
  w.eval(source);
  await flush();
  const $ = (id) => w.document.getElementById(id);
  const click = async (selector) => {
    w.document.querySelector(selector).click();
    await flush();
  };
  const input = (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  const change = (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new w.Event("change", { bubbles: true }));
  };
  return {
    w,
    $,
    api,
    calls,
    click,
    input,
    change,
    tick: () => tick(),
    data: () => data,
    set: (value) => {
      data = value;
    },
  };
}
test("empty folder import offers creation in place, without a global error; modes expose the right workflow", async (t) => {
  const p = await panel(t);
  p.api.choose = async () => ({
    kind: "missing",
    location: { token: "chosen", path: "F:\\empty" },
  });
  await p.click("#import-node");
  assert.equal(p.$("error").hidden, true);
  assert.equal(p.$("import-notice").hidden, false);
  assert.equal(p.$("import-path").textContent, "F:\\empty");
  await p.click("#create-here");
  assert.equal(p.$("create-dialog").open, true);
  assert.equal(p.$("create-location").textContent, "F:\\empty");
  assert.match(p.$("network-help").textContent, /还没有网络/);
  await p.click("#cancel-create");
  p.change("mode", "founder");
  assert.equal(p.$("founder-nav").hidden, false);
  assert.equal(p.$("page-network").hidden, false);
  await p.click("#new-network");
  assert.equal(p.$("founder-fields").hidden, false);
  assert.equal(p.$("create-count").value, "4");
});
test("node card actions target their own IDs and preserve large block heights", async (t) => {
  const p = await panel(t, [base("a"), base("b", 1)]);
  await p.click('[data-node-id="b"] [data-action="start"]');
  assert.deepEqual(p.calls, [["start", "b"]]);
  assert.equal(
    p.w.document.querySelector('[data-node-id="a"] [data-action="start"]')
      .hidden,
    false,
  );
  assert.equal(
    p.w.document.querySelector('[data-node-id="b"] [data-action="start"]')
      .hidden,
    true,
  );
  p.data().nodes[1] = {
    ...p.data().nodes[1],
    chain: "superfast-local-123",
    height: "18446744073709551615",
    peers: "2",
  };
  await p.tick();
  assert.equal(
    p.w.document.querySelector('[data-node-id="b"] .height').textContent,
    "18446744073709551615",
  );
  await p.click('[data-node-id="b"] [data-action="stop"]');
  assert.deepEqual(p.calls.at(-1), ["stop", "b"]);
});
test("switching networks isolates visible nodes and scopes batch controls", async (t) => {
  const p = await panel(t, [base("a"), base("b", 1), base("c", 2)]);
  const [first, second] = ["a", "b"].map((letter, index) => ({
    key: "genesis:" + letter.repeat(64),
    name: index ? "测试网络" : "主网络",
    kind: index ? "测试网格式" : "主网格式",
    chainId: index ? "superfast-testnet-12" : "superfast-11",
    genesisSHA256: letter.repeat(64),
    verified: true,
    nodeIds: index ? ["c"] : ["a", "b"],
  }));
  p.data().nodeGroups = [first, second];
  await p.tick();
  assert.equal(p.w.document.querySelector('[data-node-id="a"]').hidden, false);
  assert.equal(p.w.document.querySelector('[data-node-id="c"]').hidden, true);
  assert.equal(p.$("node-count").textContent, "2");
  p.change("node-network", second.key);
  assert.equal(p.w.document.querySelector('[data-node-id="a"]').hidden, true);
  assert.equal(p.w.document.querySelector('[data-node-id="c"]').hidden, false);
  assert.equal(p.$("node-count").textContent, "1");
  assert.match(p.$("node-network-meta").textContent, /superfast-testnet-12/);
  await p.click("#start-all");
  assert.equal(p.calls.at(-1)[0], "start-group");
  assert.deepEqual(JSON.parse(JSON.stringify(p.calls.at(-1)[1])), {
    key: second.key,
    nodeIds: ["c"],
  });
  p.data().nodeGroups[1] = { ...second, verified: false };
  await p.tick();
  assert.equal(p.$("start-all").disabled, true);
  assert.match(p.$("node-network-meta").textContent, /无法读取/);
  p.data().nodeGroups = [first];
  await p.tick();
  assert.equal(p.$("node-network").value, "", "a disappeared group must not silently select another network");
  assert.match(p.$("node-network-meta").textContent, /重新选择/);
  assert.equal(p.$("start-all").disabled, true);
  p.change("node-network", first.key);
  assert.equal(p.w.document.querySelector('[data-node-id="a"]').hidden, false);
});
test("port drafts are per-node, detect cross-node conflicts, and block validator P2P changes in the form", async (t) => {
  const p = await panel(t, [base("a"), { ...base("b", 1), role: "validator" }]);
  await p.click('[data-view="settings"]');
  p.input("evm", "8555");
  assert.equal(p.$("save-ports").disabled, true);
  assert.match(p.$("ports-error").textContent, /另一个节点/);
  p.input("evm", "18545");
  p.change("settings-node", "b");
  assert.equal(p.$("p2p").readOnly, true);
  assert.equal(p.$("p2p").disabled, false);
  assert.equal(p.$("evm").value, "8555");
  p.change("settings-node", "a");
  assert.equal(p.$("evm").value, "18545");
  await p.click("#save-ports");
  assert.equal(p.data().nodes[0].ports.evm, 18545);
  assert.equal(p.$("nav-dirty").hidden, true);
  assert.equal(p.$("evm").value, "18545");
});
test("creation validates password, sends fixed fields, clears password inputs and keeps errors in the dialog", async (t) => {
  const p = await panel(t);
  await p.click("#empty-founder");
  await p.click("#pick-location");
  p.input("create-password", "short");
  p.input("create-confirm", "short");
  await p.click("#submit-create");
  assert.match(p.$("create-error").textContent, /12/);
  assert.equal(p.calls.length, 0);
  p.input("create-password", "isolated-test-password");
  p.input("create-confirm", "isolated-test-password");
  p.api.createNetwork = async (value) => {
    p.calls.push(["network", { ...value }]);
    assert.equal(p.$("create-password").value, "");
    throw new Error("测试写盘失败");
  };
  await p.click("#submit-create");
  assert.equal(p.$("create-dialog").open, true);
  assert.match(p.$("create-error").textContent, /写盘失败/);
  assert.equal(p.$("error").hidden, true);
  assert.equal(p.$("create-password").value, "");
  assert.equal(p.calls[0][1].locationToken, "location");
  assert.equal(p.calls[0][1].count, 4);
});
test("logs are isolated by node; paused output and search do not render HTML", async (t) => {
  const p = await panel(t, [
    { ...base("a"), logs: "INFO first\nERROR <img src=x>\n" },
    { ...base("b", 1), logs: "node b" },
  ]);
  await p.click('[data-view="logs"]');
  await p.click("#pause-logs");
  p.data().nodes[0].logs = "INFO newer";
  await p.tick();
  assert.match(p.$("logs").textContent, /first/);
  p.input("log-search", "error");
  assert.match(p.$("logs").textContent, /<img/);
  assert.equal(p.$("logs").querySelector("img"), null);
  p.input("log-search", "");
  p.change("log-node", "b");
  assert.equal(p.$("logs").textContent, "node b");
  assert.equal(p.$("pause-logs").getAttribute("aria-pressed"), "false");
});
test("multiple import candidates require an explicit selection and cancelled location selection leaves the dialog unchanged", async (t) => {
  const p = await panel(t);
  p.api.choose = async () => ({
    kind: "candidates",
    candidates: [
      { token: "one", home: "F:\\a", chain: "superfast-local-1" },
      { token: "two", home: "F:\\b", chain: "superfast-local-1" },
    ],
  });
  await p.click("#import-node");
  assert.equal(p.$("import-candidates").hidden, false);
  p.$("candidate-list").querySelector("input").checked = false;
  p.api.importSelected = async (tokens) => {
    assert.deepEqual(Array.from(tokens), ["two"]);
    return 1;
  };
  await p.click("#confirm-import");
  assert.match(p.$("feedback").textContent, /1 个/);
  await p.click("#new-node");
  p.api.pickLocation = async () => null;
  await p.click("#pick-location");
  assert.match(p.$("create-location").textContent, /选择任意/);
  assert.equal(p.$("submit-create").disabled, true);
});

test("response counts distinguish waiting and external nodes; external controls and logs explain ownership", async (t) => {
  const p = await panel(t, [
    { ...base("a"), owned: true, chain: "superfast-local-123" },
    { ...base("b", 1), owned: true, rpc: "本机 RPC 4190 响应超时" },
    { ...base("c", 2), external: true, chain: "superfast-local-123" },
  ]);
  assert.match(
    p.$("running-count").textContent,
    /2 \/ 3.*1 个等待响应.*1 个外部运行/,
  );
  assert.match(
    p.w.document.querySelector('[data-node-id="b"] .node-rpc').textContent,
    /4190/,
  );
  const c = p.w.document.querySelector('[data-node-id="c"]');
  assert.equal(c.querySelector(".node-state").textContent, "外部运行");
  assert.ok([...c.querySelectorAll("[data-action]")].every((b) => b.hidden));
  await p.click('[data-view="logs"]');
  p.change("log-node", "c");
  assert.match(p.$("logs").textContent, /原程序/);
  await p.click('[data-view="settings"]');
  p.change("settings-node", "c");
  assert.equal(p.$("comet").readOnly, true);
  assert.equal(p.$("comet").disabled, false);
});
test("manage dialog renames and removes records, closes stale cards, and disallows owned removal", async (t) => {
  const p = await panel(t, [
    { ...base("a"), owned: true },
    { ...base("b", 1), role: "imported" },
  ]);
  await p.click('[data-node-id="a"] .manage-node');
  assert.equal(p.$("remove-node").disabled, true);
  await p.click("#close-manage");
  await p.click('[data-node-id="b"] .manage-node');
  p.input("manage-name", "命令行节点");
  await p.click("#save-node-name");
  assert.equal(p.data().nodes[1].name, "命令行节点");
  await p.click('[data-node-id="b"] .manage-node');
  await p.click("#manage-folder");
  assert.equal(p.calls.at(-1)[1].id, "b");
  await p.click("#remove-node");
  assert.equal(p.w.document.querySelector('[data-node-id="b"]'), null);
  assert.match(p.$("feedback").textContent, /文件保持/);
  assert.equal(p.$("manage-dialog").open, false);
});

test("copy creates independent nodes using a fixed source ID; configuration buttons choose only known files", async (t) => {
  const p = await panel(t, [{ ...base("a"), role: "validator" }, base("b", 1)]);
  await p.click('[data-node-id="a"] .clone-node');
  assert.equal(p.$("create-title").textContent, "复制节点配置");
  assert.match(p.$("clone-note").textContent, /普通节点/);
  assert.equal(p.$("ordinary-fields").hidden, true);
  await p.click("#pick-location");
  p.input("create-count", "2");
  await p.click("#submit-create");
  assert.equal(p.calls.at(-1)[0], "clone");
  assert.equal(p.calls.at(-1)[1].sourceId, "a");
  assert.equal(p.calls.at(-1)[1].count, 2);
  await p.click('[data-node-id="b"] .open-config');
  assert.equal(p.calls.at(-1)[1].id, "b");
  assert.equal(p.calls.at(-1)[1].kind, "node");
  await p.click('[data-node-id="a"] .manage-node');
  p.change("config-kind", "app");
  await p.click("#manage-config");
  assert.equal(p.calls.at(-1)[1].id, "a");
  assert.equal(p.calls.at(-1)[1].kind, "app");
});

test("server workflow clears passwords and deploys only to the selected empty container", async (t) => {
  const p = await panel(t, [base("a")]);
  const data = { servers: [], containers: [] };
  let inventory = [];
  p.api.remoteStatus = async () => data;
  p.api.remoteInventory = async () => inventory;
  p.api.remoteAdd = async (v) => {
    assert.equal(p.$("server-password").value, "");
    assert.equal(v.os, "windows");
    data.servers.push({
      id: "server",
      name: v.name,
      host: v.host,
      port: v.port,
      os: v.os,
      username: v.username,
      connected: true,
    });
    return "server";
  };
  p.api.remoteReserve = async () => {
    data.containers.push({
      id: "container",
      serverId: "server",
      phase: "empty",
    });
    inventory = [
      {
        id: "container",
        name: "node-1",
        managed: true,
        deployable: true,
        state: "created",
        status: "Created",
      },
    ];
  };
  p.api.remoteDeploy = async (v) => p.calls.push(["deploy", { ...v }]);
  p.w.eval(
    await readFile(
      new URL("./cosmos/remote-panel.mjs", import.meta.url),
      "utf8",
    ),
  );
  await p.click("#remote-nav");
  await p.click("#add-server");
  p.input("server-name", "服务器");
  p.input("server-host", "192.0.2.1");
  p.change("server-os", "windows");
  p.input("server-user", "node");
  p.input("server-password", "ephemeral-test-password");
  await p.click('#server-form button[type="submit"]');
  assert.equal(p.$("server-dialog").open, false);
  await p.click("#reserve-container");
  p.input("container-name", "node-1");
  await p.click('#reserve-form button[type="submit"]');
  await p.click("#open-deploy");
  assert.equal(p.$("deploy-container").value, "container");
  assert.equal(p.$("deploy-source").value, "a");
  p.input("deploy-peers", "a".repeat(40) + "@192.0.2.2:26656");
  await p.click("#submit-deploy");
  assert.equal(p.calls.at(-1)[1].containerId, "container");
  assert.equal(p.calls.at(-1)[1].sourceId, "a");
});
