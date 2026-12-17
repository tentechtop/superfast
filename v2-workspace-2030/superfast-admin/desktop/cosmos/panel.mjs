const api = window.cosmos;
const $ = (id) => document.getElementById(id);
const ports = ["evm", "comet", "grpc", "p2p"];
const restDefaults = { enabled: false, port: 1317 };
const logFields = ["fileMB", "days", "totalMB"],
  logDefaults = { fileMB: 10, days: 7, totalMB: 100 },
  logDrafts = new Map();
let filledLogs = "";
let snapshot = { nodes: [], networks: [], progress: "", busy: false };
let busy = "loading",
  polling = false,
  generation = 0,
  known = false,
  page = "node",
  mode = "normal";
let locationChoice = null,
  createKind = "normal",
  cloneSource = "",
  selectedNodeGroup = "",
  requireNetworkSelection = false,
  pendingNetworkId = "",
  beforeImportedNodeIds = null,
  settingsId = "",
  logId = "",
  filledSettings = "";
let genesisDraft = null;
let paused = false,
  visibleLogs = "",
  lastLogId = "";
const drafts = new Map(),
  cards = new Map(),
  networkCards = new Map(),
  observations = new Map();
const descriptions = {
  node: "在这里创建、导入和管理多个本机节点。",
  network: "准备创世文件、验证者与本机网络。",
  logs: "按节点查看输出，定位运行问题。",
  settings: "管理节点日志、端口、存储和应用外观。",
  wallets: "管理助记词钱包与软件解锁密码。",
  earnings: "查看当前钱包的委托收益、验证者佣金与解绑进度。",
  governance: "共同管理提案、成员与网络资金。",
  remote: "添加服务器，选择容器部署并管理节点。",
};
const nodeById = (id) => snapshot.nodes.find((n) => n.id === id);
const blocked = () => Boolean(busy) || snapshot.busy || !known;
let managingId = "";
function openManage(id) {
  if (blocked()) return;
  const n = nodeById(id);
  if (!n) return;
  managingId = id;
  $("manage-name").value = n.name;
  $("manage-home").textContent = n.home;
  $("manage-endpoint").textContent =
    `CometBFT RPC · http://127.0.0.1:${n.ports.comet}`;
  $("manage-source").textContent = n.portSource
    ? `端口来源：${n.portSource}`
    : "端口由面板保存";
  message("manage-error", "");
  $("manage-dialog").showModal();
  renderManage();
}
function renderManage() {
  if (!$("manage-dialog").open) return;
  const n = nodeById(managingId);
  if (!n) {
    $("manage-dialog").close();
    return;
  }
  $("manage-state").textContent = stateLabel(n)[0];
  for (const e of $("manage-form").querySelectorAll("input,button"))
    e.disabled = blocked();
  $("remove-node").disabled = blocked() || n.owned;
  $("remove-help").textContent = n.owned
    ? "安全停止此节点后，可从列表移除。"
    : "移除只取消管理记录，保留全部节点文件。";
}
function closeManage() {
  if (!blocked()) $("manage-dialog").close();
}
$("close-manage").addEventListener("click", closeManage);
$("manage-dialog").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeManage();
});
$("manage-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = managingId,
    name = $("manage-name").value.trim();
  if (blocked()) return;
  void perform("保存节点名称", async () => {
    await api.renameNode({ id, name });
    $("manage-dialog").close();
    message("feedback", "节点名称已保存。");
  });
});
$("manage-folder").addEventListener(
  "click",
  () =>
    void perform("打开节点目录", () =>
      api.openFolder({ kind: "node", id: managingId }),
    ),
);
$("manage-config").addEventListener(
  "click",
  () =>
    void perform("打开配置文件", () =>
      api.openConfig({ id: managingId, kind: $("config-kind").value }),
    ),
);
$("remove-node").addEventListener(
  "click",
  () =>
    void perform("移除管理记录", async () => {
      if (await api.removeNode(managingId)) {
        $("manage-dialog").close();
        message("feedback", "已移除管理记录，节点文件保持原位置。");
      }
    }),
);
function message(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}
function make(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label, action, className = "") {
  const b = make("button", className, label);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
}
function openPage(name) {
  page = name;
  message("error", "");
  message("feedback", "");
  message("progress", "");
  for (const e of document.querySelectorAll("[data-page]"))
    e.hidden = e.dataset.page !== name;
  for (const e of document.querySelectorAll("[data-view]")) {
    if (e.dataset.view === name) e.setAttribute("aria-current", "page");
    else e.removeAttribute("aria-current");
  }
  const nav = document.querySelector(`[data-view="${name}"]`);
  $("page-title").textContent = nav.title;
  $("page-description").textContent = descriptions[name];
  window.scrollTo({ top: 0 });
  renderLogs();
}
function switchMode(value) {
  mode = value;
  $("mode").value = value;
  $("founder-nav").hidden = value !== "founder";
  $("governance-nav").hidden = value !== "founder";
  openPage(value === "founder" ? "network" : "node");
}
$("mode").addEventListener("change", () => switchMode($("mode").value));
for (const e of document.querySelectorAll("[data-view]"))
  e.addEventListener("click", () => openPage(e.dataset.view));
const tabs = [...document.querySelectorAll("[data-tab]")];
function selectTab(name, focus = false) {
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    $("settings-" + tab.dataset.tab).hidden = !active;
    if (active && focus) tab.focus();
  }
  $("settings-picker").hidden = name === "about" || name === "appearance";
}
for (const [index, tab] of tabs.entries()) {
  tab.addEventListener("click", () => selectTab(tab.dataset.tab));
  tab.addEventListener("keydown", (e) => {
    const next =
      e.key === "ArrowRight"
        ? (index + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (index + tabs.length - 1) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : undefined;
    if (next !== undefined) {
      e.preventDefault();
      selectTab(tabs[next].dataset.tab, true);
    }
  });
}
function stateLabel(n) {
  if (n.stopping) return ["正在停止", "waiting"];
  if (n.owned) return n.chain ? ["运行中", "ready"] : ["等待响应", "waiting"];
  if (n.external) return ["外部运行", "ready"];
  if (n.rpc) return ["连接异常", "waiting"];
  if (n.error || n.actionError) return ["运行异常", "failed"];
  return ["已停止", "idle"];
}
function syncOptions(select, items, placeholder) {
  const signature = JSON.stringify(items);
  if (select.dataset.options === signature) return;
  select.dataset.options = signature;
  const old = select.value;
  select.replaceChildren();
  if (!items.length) {
    const option = make("option", "", placeholder);
    option.value = "";
    select.append(option);
  }
  for (const [id, name] of items) {
    const option = make("option", "", name);
    option.value = id;
    select.append(option);
  }
  if (items.some(([id]) => id === old)) select.value = old;
}
function dirty(node) {
  const draft = drafts.get(node?.id);
  const rest = node?.rest || restDefaults;
  return (
    Boolean(draft) &&
    (ports.some(
      (name) => Number(draft[name]) !== node.ports[name] || draft[name] === "",
    ) ||
      draft.restEnabled !== rest.enabled ||
      draft.restPort === "" ||
      Number(draft.restPort) !== rest.port)
  );
}
function renderNodes() {
  const totalReady = snapshot.nodes.filter(
    (n) => n.chain && !n.stopping,
  ).length;
  const totalWaiting = snapshot.nodes.filter(
    (n) => n.owned && !n.chain && !n.stopping,
  ).length;
  const totalExternal = snapshot.nodes.filter((n) => n.external).length;
  const summary =
    `${totalReady} 个已响应` +
    (totalWaiting ? ` · ${totalWaiting} 个等待响应` : "") +
    (totalExternal ? ` · ${totalExternal} 个外部运行` : "");
  const groups = snapshot.nodeGroups || [];
  const createdGroup = groups.find((group) => group.networkId && group.networkId === pendingNetworkId);
  const importedNode = beforeImportedNodeIds && snapshot.nodes.find((node) => !beforeImportedNodeIds.has(node.id));
  const importedGroup = importedNode && groups.find((group) => group.nodeIds.includes(importedNode.id));
  if (createdGroup) {
    selectedNodeGroup = createdGroup.key;
    pendingNetworkId = "";
    requireNetworkSelection = false;
  } else if (importedGroup) {
    selectedNodeGroup = importedGroup.key;
    beforeImportedNodeIds = null;
    requireNetworkSelection = false;
  }
  if (!groups.length) {
    selectedNodeGroup = "";
    requireNetworkSelection = false;
  } else if (selectedNodeGroup && !groups.some((group) => group.key === selectedNodeGroup)) {
    selectedNodeGroup = "";
    requireNetworkSelection = true;
  } else if (!selectedNodeGroup && !requireNetworkSelection) {
    selectedNodeGroup = groups[0].key;
  }
  syncOptions(
    $("node-network"),
    [
      ...(requireNetworkSelection ? [["", "网络有变化，请重新选择"]] : []),
      ...groups.map((group) => [
        group.key,
        `${group.name} · ${group.kind}${group.verified ? ` · ${group.genesisSHA256.slice(0, 8)}` : ""} · ${group.nodeIds.length} 节点`,
      ]),
    ],
    "尚无网络",
  );
  $("node-network").value = selectedNodeGroup;
  $("node-network").disabled = blocked();
  $("node-network-filter").hidden = !groups.length;
  $("node-network-count").textContent = `（${groups.length} 个）`;
  const group = groups.find((g) => g.key === selectedNodeGroup);
  const visibleIds = new Set(group?.nodeIds || []);
  const visible = snapshot.nodes.filter((n) => visibleIds.has(n.id));
  const running = visible.filter((n) => n.owned).length;
  const ready = visible.filter((n) => n.chain && !n.stopping).length;
  const waiting = visible.filter(
    (n) => n.owned && !n.chain && !n.stopping,
  ).length;
  const external = visible.filter((n) => n.external).length;
  $("node-network-meta").textContent = !group
    ? "已选择的网络发生变化，请重新选择后管理。"
    : group.verified
      ? `${group.kind} · 链 ID ${group.chainId} · 创世 ${group.genesisSHA256.slice(0, 12)}`
      : "无法读取或确认创世文件；此节点仍可单独管理。";
  $("node-count").textContent = String(visible.length);
  $("node-total").textContent = `${snapshot.nodes.length} 个节点`;
  $("sidebar-state").textContent = summary;
  document.body.dataset.health = totalWaiting
    ? "waiting"
    : totalReady
      ? "ready"
      : "idle";
  $("empty-nodes").hidden = snapshot.nodes.length > 0;
  $("batch-actions").hidden = !visible.length;
  $("running-count").textContent =
    `${ready} / ${visible.length} 个节点已响应` +
    (waiting ? ` · ${waiting} 个等待响应` : "") +
    (external ? ` · ${external} 个外部运行` : "");
  $("start-all").disabled =
    blocked() ||
    !group?.verified ||
    visible.every((n) => n.owned || n.external);
  $("stop-all").disabled = blocked() || !group?.verified || !running;
  for (const id of [
    "import-node",
    "new-node",
    "empty-new",
    "empty-founder",
    "new-network",
    "storage-new",
    "storage-import",
  ])
    $(id).disabled = blocked();
  for (const n of snapshot.nodes) {
    let card = cards.get(n.id);
    if (!card) {
      card = make("article", "card node-card");
      card.dataset.nodeId = n.id;
      const heading = make("div", "node-heading"),
        title = make("div");
      title.append(make("h2", "node-title"), make("p", "chain-label"));
      heading.append(title, make("span", "badge node-state"));
      const stats = make("div", "node-stats");
      for (const [key, label] of [
        ["height", "最新区块"],
        ["peers", "已连接节点"],
      ]) {
        const cell = make("div");
        cell.append(make("small", "", label), make("strong", key, "—"));
        stats.append(cell);
      }
      const actions = make("div", "card-actions"),
        links = make("div", "actions"),
        controls = make("div", "actions");
      links.append(
        button(
          "日志",
          () => {
            logId = n.id;
            $("log-node").value = n.id;
            paused = false;
            openPage("logs");
          },
          "text-button",
        ),
        button(
          "端口与 REST",
          () => {
            settingsId = n.id;
            $("settings-node").value = n.id;
            filledSettings = "";
            openPage("settings");
            selectTab("ports");
            renderSettings();
          },
          "text-button",
        ),
        button("管理", () => openManage(n.id), "text-button manage-node"),
        button(
          "配置文件",
          () =>
            void perform("打开节点配置", () =>
              api.openConfig({ id: n.id, kind: "node" }),
            ),
          "text-button open-config",
        ),
        button(
          "删除",
          () => void perform("核验删除范围", () => window.openNodeDelete(n.id)),
          "text-button danger delete-node",
        ),
      );
      const clone = button(
        "复制",
        () => openCreate("clone", undefined, n.id),
        "clone-node",
      );
      clone.title = "按此网络配置创建新节点，使用独立身份";
      controls.append(clone);
      for (const [key, label] of [
        ["restart", "重启"],
        ["stop", "停止"],
        ["start", "启动节点"],
      ]) {
        const b = button(
          label,
          () => void perform(`${label} · ${n.name}`, () => api[key](n.id)),
          key === "start" ? "primary" : "",
        );
        b.dataset.action = key;
        controls.append(b);
      }
      actions.append(links, controls);
      card.append(
        heading,
        stats,
        make("p", "path-caption"),
        make("p", "node-rpc"),
        make("p", "node-error"),
        actions,
      );
      cards.set(n.id, card);
      $("node-list").append(card);
    }
    card.hidden = !visibleIds.has(n.id);
    card.querySelector(".node-title").textContent = n.name;
    card.querySelector(".chain-label").textContent =
      (n.role === "validator"
        ? "验证者"
        : n.role === "full"
          ? "普通节点"
          : "已导入节点") +
      " · " +
      (n.chain || n.chainId || "启动后读取网络");
    const [label, tone] = stateLabel(n),
      badge = card.querySelector(".node-state");
    badge.textContent = label;
    badge.dataset.tone = tone;
    card.querySelector(".height").textContent = n.height ?? "—";
    card.querySelector(".peers").textContent = n.peers ?? "—";
    card.querySelector(".path-caption").textContent = n.home;
    card.querySelector(".path-caption").title = n.home;
    const error = card.querySelector(".node-error");
    error.textContent = n.actionError || n.error || n.logError || "";
    error.hidden = !error.textContent;
    const rpc = card.querySelector(".node-rpc");
    rpc.textContent = n.external
      ? "当前由外部程序运行，可查看状态。请先在原程序安全停止，再通过本面板启动以管理启停和日志。"
      : n.rpc || "";
    rpc.hidden = !rpc.textContent;
    card.querySelector(".clone-node").disabled = blocked();
    for (const b of card.querySelectorAll("[data-action]")) {
      const action = b.dataset.action;
      b.hidden = action === "start" ? n.owned || n.external : !n.owned;
      b.disabled = blocked() || (action === "restart" && n.stopping);
    }
  }
  for (const [id, card] of cards)
    if (!nodeById(id)) {
      card.remove();
      cards.delete(id);
      drafts.delete(id);
    }
}
function renderNetworks() {
  const own = snapshot.networks.filter((n) => n.created);
  $("empty-networks").hidden = own.length > 0;
  for (const network of own) {
    let card = networkCards.get(network.id);
    if (!card) {
      card = make("article", "card network-card");
      card.append(
        make("h2", "network-title"),
        make("p", "chain-label"),
        make("div", "network-status"),
      );
      const actions = make("div", "actions");
      for (const [action, label, fn] of [
        ["start", "启动网络", () => api.startAll(network.id)],
        ["stop", "停止网络", () => api.stopAll(network.id)],
        ["export", "导出公开配置", () => api.exportNetwork(network.id)],
      ]) {
        const b = button(
          label,
          () => void perform(label, fn),
          action === "start" ? "primary" : "",
        );
        b.dataset.action = action;
        actions.append(b);
      }
      card.append(actions);
      networkCards.set(network.id, card);
      $("network-list").append(card);
    }
    const nodes = snapshot.nodes.filter(
      (n) => n.groupId === network.id && n.role === "validator",
    );
    const ready = nodes.filter((n) => n.chain && !n.stopping).length;
    let height = 0n;
    for (const n of nodes)
      if (/^\d+$/.test(n.height || "") && BigInt(n.height) > height)
        height = BigInt(n.height);
    const previous = observations.get(network.id);
    if (!previous || height < previous.height || height > previous.height)
      observations.set(network.id, {
        height,
        time: Date.now(),
        advanced: Boolean(previous && height > previous.height),
      });
    const seen = observations.get(network.id);
    const producing =
      height > 0n && seen.advanced && Date.now() - seen.time < 15000;
    card.querySelector(".network-title").textContent = network.name;
    card.querySelector(".chain-label").textContent =
      network.chainId + " · 创世校验 " + network.genesisSHA256.slice(0, 12);
    const status = card.querySelector(".network-status");
    status.replaceChildren(
      make(
        "strong",
        "",
        ready ? (producing ? "正在出块" : "等待出块") : "尚未启动",
      ),
      make(
        "span",
        "",
        `验证者已响应 ${ready} / ${network.validatorCount} · 最新高度 ${height || "—"}`,
      ),
    );
    for (const b of card.querySelectorAll("[data-action]"))
      b.disabled =
        blocked() ||
        (b.dataset.action === "stop" && !nodes.some((n) => n.owned)) ||
        (b.dataset.action === "start" &&
          nodes.every((n) => n.owned || n.external));
  }
}
function fillSettings() {
  const node = nodeById(settingsId);
  if (!node) return;
  const rest = node.rest || restDefaults;
  const draft = drafts.get(settingsId) || {
    ...node.ports,
    restEnabled: rest.enabled,
    restPort: rest.port,
  };
  for (const name of ports) $(name).value = draft[name];
  $("rest-enabled").checked = draft.restEnabled;
  $("rest-port").value = draft.restPort;
  filledSettings = settingsId;
}
function validateFields(show = true) {
  const node = nodeById(settingsId);
  if (!node) return false;
  const names = [...ports, "rest-port"];
  const values = names.map((name) => $(name).valueAsNumber);
  const active = $("rest-enabled").checked ? values : values.slice(0, -1);
  const other = snapshot.nodes
    .filter((n) => n.id !== settingsId)
    .flatMap((n) => [
      ...Object.values(n.ports),
      ...(n.rest?.enabled ? [n.rest.port] : []),
    ]);
  let error = "";
  for (const [i, name] of names.entries()) {
    const value = values[i];
    const invalid = !Number.isInteger(value) || value < 1024 || value > 65535;
    const duplicate =
      (name !== "rest-port" || $("rest-enabled").checked) &&
      (active.filter((v) => v === value).length > 1 || other.includes(value));
    if (show)
      $(name).setAttribute("aria-invalid", String(invalid || duplicate));
    if (invalid) error = "请输入 1024–65535 之间的整数端口。";
    else if (duplicate && !error)
      error = "这个端口已被本节点或另一个节点使用，请换一个端口。";
  }
  if (show) message("ports-error", error);
  return !error;
}
function renderSettings() {
  syncOptions(
    $("settings-node"),
    snapshot.nodes.map((n) => [n.id, n.name]),
    "尚未添加节点",
  );
  if (!nodeById(settingsId)) settingsId = snapshot.nodes[0]?.id || "";
  $("settings-node").value = settingsId;
  const n = nodeById(settingsId);
  renderLogSettings(n);
  $("ports-form").hidden = !n;
  $("no-settings-node").hidden = Boolean(n);
  $("open-node-folder").disabled = blocked() || !n;
  $("open-panel-folder").disabled = blocked();
  $("storage-home").textContent = n?.home || "尚未添加节点";
  if (n) {
    if (filledSettings !== settingsId) fillSettings();
    const locked = blocked() || n.owned || n.external;
    for (const name of ports) {
      $(name).disabled = blocked();
      $(name).readOnly =
        n.owned || n.external || (name === "p2p" && n.role === "validator");
    }
    $("rest-enabled").disabled = locked;
    $("rest-switch-help").textContent = n.external
      ? "外部节点运行中，请先在原程序中停止，才能更改此设置。"
      : n.owned
        ? "节点运行中，请先停止此节点，修改后再启动。"
        : "设置保存后，将在下次启动此节点时生效。";
    $("rest-port").disabled = blocked() || !$("rest-enabled").checked;
    $("rest-port").readOnly = n.owned || n.external;
    $("rest-url").textContent = $("rest-enabled").checked
      ? `面板配置地址：http://127.0.0.1:${$("rest-port").value || "端口"}，保存后启动生效。`
      : "REST 在面板中未启用。";
    $("p2p-help").textContent =
      n.role === "validator"
        ? "保留已有网络的连接端口，不在此单独修改"
        : "修改后须同步调整其他节点的连接地址";
    $("ports-lock").hidden = !n.owned && !n.external;
    $("ports-lock").textContent = n.external
      ? "请在原程序中安全停止外部节点，再修改端口和 REST。"
      : "节点运行期间不能修改端口和 REST，请先停止这个节点。";
    const changed = dirty(n);
    $("save-ports").disabled = locked || !changed || !validateFields(false);
    $("reset-ports").disabled = locked || !changed;
    $("saved").textContent = changed ? "有未保存的修改" : "没有待保存的修改";
    $("saved").dataset.dirty = String(changed);
  }
  const any = snapshot.nodes.some(dirty);
  $("tab-dirty").hidden = !any;
  const logChanged = snapshot.nodes.some(logDirty);
  $("logging-dirty").hidden = !logChanged;
  $("nav-dirty").hidden = !any && !logChanged;
}
function logDirty(n) {
  const draft = logDrafts.get(n?.id),
    saved = n?.logSettings || logDefaults;
  return (
    Boolean(draft) &&
    logFields.some((k) => draft[k] === "" || Number(draft[k]) !== saved[k])
  );
}
function validateLogFields(show = true) {
  const file = $("log-fileMB").valueAsNumber,
    days = $("log-days").valueAsNumber,
    total = $("log-totalMB").valueAsNumber;
  const error =
    !Number.isInteger(file) || file < 1 || file > 1024
      ? "单文件大小请输入 1–1024 MB 的整数。"
      : !Number.isInteger(days) || days < 1 || days > 365
        ? "保留天数请输入 1–365 的整数。"
        : !Number.isInteger(total) || total < file || total > 102400
          ? "总空间上限须不小于单文件大小，且不超过 102400 MB。"
          : "";
  if (show) message("logging-error", error);
  return !error;
}
function renderLogSettings(n) {
  $("logging-form").hidden = !n;
  $("no-logging-node").hidden = Boolean(n);
  $("open-log-folder").disabled = blocked() || !n?.logDirectory;
  if (!n) return;
  if (filledLogs !== n.id) {
    const draft = logDrafts.get(n.id) || n.logSettings || logDefaults;
    for (const k of logFields) $("log-" + k).value = draft[k];
    filledLogs = n.id;
    message("logging-error", "");
  }
  for (const k of logFields) $("log-" + k).disabled = blocked();
  $("logging-path").textContent = n.logDirectory || "首次启动后创建日志目录";
  message("logging-runtime-error", n.logError || "");
  const changed = logDirty(n);
  $("save-logging").disabled =
    blocked() || !changed || !validateLogFields(false);
  $("reset-logging").disabled = blocked() || !changed;
  $("logging-saved").textContent = changed
    ? "有未保存的修改"
    : "没有待保存的修改";
}
for (const k of logFields)
  $("log-" + k).addEventListener("input", () => {
    logDrafts.set(
      settingsId,
      Object.fromEntries(logFields.map((f) => [f, $("log-" + f).value])),
    );
    validateLogFields();
    renderSettings();
  });
$("reset-logging").addEventListener("click", () => {
  logDrafts.delete(settingsId);
  filledLogs = "";
  renderSettings();
});
$("logging-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = settingsId;
  if (blocked() || !validateLogFields() || !logDirty(nodeById(id))) return;
  void perform("保存日志设置", async () => {
    await api.saveLogSettings({
      id,
      settings: Object.fromEntries(
        logFields.map((k) => [k, $("log-" + k).valueAsNumber]),
      ),
    });
    logDrafts.delete(id);
    filledLogs = "";
    message(
      "feedback",
      "日志设置已保存并应用。外部程序运行的节点在本面板接管启动后记录日志。",
    );
  });
});
$("open-log-folder").addEventListener(
  "click",
  () =>
    void perform("打开日志目录", () =>
      api.openFolder({ kind: "logs", id: settingsId }),
    ),
);
$("settings-node").addEventListener("change", () => {
  settingsId = $("settings-node").value;
  filledSettings = "";
  message("ports-error", "");
  renderSettings();
});
function recordPortDraft() {
  drafts.set(settingsId, {
    ...Object.fromEntries(ports.map((p) => [p, $(p).value])),
    restEnabled: $("rest-enabled").checked,
    restPort: $("rest-port").value,
  });
  validateFields();
  renderSettings();
}
for (const name of [...ports, "rest-port"])
  $(name).addEventListener("input", () => {
    recordPortDraft();
  });
$("rest-enabled").addEventListener("change", () => {
  const port = $("rest-port").valueAsNumber;
  if (
    !$("rest-enabled").checked &&
    (!Number.isInteger(port) || port < 1024 || port > 65535)
  )
    $("rest-port").value = (nodeById(settingsId)?.rest || restDefaults).port;
  recordPortDraft();
});
$("reset-ports").addEventListener("click", () => {
  drafts.delete(settingsId);
  filledSettings = "";
  message("ports-error", "");
  renderSettings();
});
$("ports-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = settingsId;
  if (!validateFields() || !dirty(nodeById(id))) return;
  void perform("保存端口", async () => {
    await api.savePorts({
      id,
      ports: Object.fromEntries(ports.map((p) => [p, $(p).valueAsNumber])),
      rest: {
        enabled: $("rest-enabled").checked,
        port: $("rest-port").valueAsNumber,
      },
    });
    drafts.delete(id);
    filledSettings = "";
    message("feedback", "端口与 REST 设置已保存，下次启动该节点时生效。");
  });
});
function renderLogs() {
  const hasNodes = snapshot.nodes.length > 0;
  syncOptions(
    $("log-node"),
    snapshot.nodes.map((n) => [n.id, n.name]),
    "尚未添加节点",
  );
  $("log-node").disabled = blocked() || !hasNodes;
  $("log-node").hidden = !hasNodes;
  $("log-search").disabled = !hasNodes;
  $("pause-logs").disabled = !hasNodes;
  $("follow-logs").disabled = !hasNodes;
  $("log-toolbar").hidden = !hasNodes;
  $("logs-empty").hidden = hasNodes;
  $("logs").hidden = !hasNodes;
  $("log-count").closest(".log-footer").hidden = !hasNodes;
  if (!nodeById(logId)) logId = snapshot.nodes[0]?.id || "";
  $("log-node").value = logId;
  if (lastLogId !== logId) {
    paused = false;
    visibleLogs = "";
    lastLogId = logId;
  }
  if (!paused) visibleLogs = nodeById(logId)?.logs || "";
  const query = $("log-search").value.trim().toLowerCase();
  const lines = visibleLogs ? visibleLogs.trimEnd().split(/\r?\n/) : [];
  const result = query
    ? lines.filter((line) => line.toLowerCase().includes(query))
    : lines;
  const text = result.length
    ? result.join("\n")
    : query && visibleLogs
      ? "没有匹配的日志。"
      : nodeById(logId)?.external
        ? "此节点由外部程序启动，日志请在原程序中查看。安全停止后，通过本面板启动即可在这里查看新的运行日志。"
        : "暂无日志，通过本面板启动节点后会显示运行信息。";
  if ($("logs").textContent !== text) $("logs").textContent = text;
  if (page === "logs" && $("follow-logs").checked)
    $("logs").scrollTop = $("logs").scrollHeight;
  $("log-count").textContent = query
    ? `${result.length} / ${lines.length} 行`
    : `${lines.length} 行`;
  $("pause-logs").textContent = paused ? "恢复更新" : "暂停更新";
  $("pause-logs").setAttribute("aria-pressed", String(paused));
  $("log-mode").textContent = paused
    ? "已暂停显示"
    : "最近约 24,000 个字符 · 每 2 秒更新";
}
$("logs-go-nodes").addEventListener("click", () => openPage("node"));
$("log-node").addEventListener("change", () => {
  logId = $("log-node").value;
  renderLogs();
});
$("log-search").addEventListener("input", renderLogs);
$("pause-logs").addEventListener("click", () => {
  paused = !paused;
  renderLogs();
});
$("follow-logs").addEventListener("change", renderLogs);
$("logs").addEventListener("scroll", () => {
  if (
    $("logs").scrollHeight - $("logs").scrollTop - $("logs").clientHeight >
    40
  )
    $("follow-logs").checked = false;
});
function render() {
  renderNodes();
  renderNetworks();
  renderSettings();
  renderLogs();
  renderManage();
  renderGenesisDrafts();
  message("progress", snapshot.progress);
  if ($("create-dialog").open) {
    message("create-progress", snapshot.progress);
    for (const e of $("create-form").querySelectorAll("input,select,button"))
      e.disabled = blocked();
    $("submit-create").disabled =
      blocked() ||
      !locationChoice ||
      (createKind === "normal" && !$("create-network-id").value);
  }
}
function inputField(parent, id, label, value = "", type = "text") {
  const l = make("label", "field-label", label), i = make("input");
  i.id = id; i.type = type; i.value = value; l.htmlFor = id;
  parent.append(l, i); return i;
}
const fundLabels = {
  community: "社区", airdrop: "空投", ecosystem: "生态", network: "网络",
  team: "团队（锁仓）", founder: "创始人（锁仓）", operations: "运营", liquidity: "流动性",
};
function ensureGenesisFields() {
  const host = $("founder-fields");
  if (host.dataset.genesisBuilt) return;
  host.dataset.genesisBuilt = "1";
  host.replaceChildren();
  const intro = make("p", "form-help", "创建新的独立网络。初始发行量为创世发行，后续仍按现有增发规则；所有高度期限使用整数区块数。");
  host.append(intro);
  for (const id of ["create-password", "create-confirm", "create-stake"]) {
    const legacy = make("input"); legacy.id = id; legacy.hidden = true; legacy.type = id === "create-stake" ? "text" : "password"; host.append(legacy);
  }
  const typeRow = make("div", "form-grid");
  const typeLabel = make("label", "field-label", "网络格式"), type = make("select");
  type.id = "genesis-network-type";
  for (const [value, text] of [["local", "本地开发网"], ["testnet", "测试网格式"], ["mainnet", "主网格式（仍需另行公网部署）"]]) { const o = make("option", "", text); o.value = value; type.append(o); }
  typeLabel.htmlFor = type.id; typeRow.append(typeLabel, type);
  inputField(typeRow, "genesis-chain-number", "网络编号", String(Date.now()));
  host.append(typeRow);
  inputField(host, "genesis-initial-supply", "初始发行量（SFAST）", "10000000000");
  host.append(make("h3", "", "八类用途预算与默认收款账户"), make("p", "form-help", "预算资金保留在链上；默认账户只作为后续治理拨付的预填地址，治理提案仍可选择其他地址。团队与创始人预算继续锁仓。"));
  const budgets = make("div", "genesis-budget-list");
  const defaults = { community: "299900000000", airdrop: "100000000", ecosystem: "200000000000", network: "200000000000", team: "80000000000", founder: "20000000000", operations: "150000000000", liquidity: "50000000000" };
  for (const name of Object.keys(fundLabels)) {
    const row = make("div", "genesis-budget"); row.dataset.fund = name;
    inputField(row, `genesis-budget-${name}`, fundLabels[name] + "预算（SFAST）", defaults[name]);
    inputField(row, `genesis-recipient-${name}`, "默认收款地址（可留空）");
    budgets.append(row);
  }
  host.append(budgets);
  inputField(host, "genesis-grants", "初始账户余额（每行：预算,地址,金额；可留空）", "");
  $("genesis-grants").placeholder = "community,superfast1...,1000\nairdrop,0x...,10";
  host.append(make("h3", "", "初始验证者钱包"), make("p", "form-help", "每个验证者使用独立钱包。可选择本机钱包，也可填写外部钱包地址和压缩公钥，再通过签名包完成离线签名。"));
  const validators = make("div", "genesis-validator-list"); validators.id = "genesis-validator-list"; host.append(validators);
  function renderValidatorRows() {
    validators.replaceChildren();
    const count = Math.max(4, Math.min(8, Number($("create-count")?.value || 4)));
    for (let i = 0; i < count; i++) {
      const row = make("div", "genesis-validator"); row.dataset.index = String(i);
      row.append(make("h4", "", `验证者 ${i + 1}`));
      const kind = make("select", "genesis-wallet-kind"); kind.id = `genesis-wallet-kind-${i}`;
      for (const [value, text] of [["local", "选择本机钱包"], ["external", "外部钱包"]]) { const o = make("option", "", text); o.value = value; kind.append(o); }
      row.append(kind);
      const local = make("select", "genesis-wallet"); local.id = `genesis-wallet-${i}`; row.append(local);
      const address = inputField(row, `genesis-external-address-${i}`, "外部钱包地址（superfast / 0x）");
      const key = inputField(row, `genesis-external-key-${i}`, "外部压缩公钥（0x…）");
      inputField(row, `genesis-stake-${i}`, "初始自质押（SFAST）", "100000");
      address.hidden = key.hidden = true; row.querySelectorAll("label").forEach((l) => { if (l.htmlFor === address.id || l.htmlFor === key.id) l.hidden = true; });
      kind.onchange = () => { const ext = kind.value === "external"; local.hidden = !local.hidden ? ext : true; address.hidden = key.hidden = !ext; row.querySelectorAll("label").forEach((l) => { if (l.htmlFor === address.id || l.htmlFor === key.id) l.hidden = !ext; }); };
      validators.append(row);
    }
    void fillGenesisWallets();
  }
  $("create-count").addEventListener("input", renderValidatorRows);
  renderValidatorRows();
  host.append(make("h3", "", "治理计划（创建后仍需原创世账户签名生效）"));
  inputField(host, "genesis-governors", "计划治理成员（每行一个地址）", "");
  $("genesis-governors").outerHTML = `<textarea id="genesis-governors" rows="3" placeholder="superfast1…\nsuperfast1…"></textarea>`;
  inputField(host, "genesis-threshold", "治理签名门槛", "2", "number");
  inputField(host, "genesis-voting-blocks", "投票期限（区块）", "120000", "number");
  inputField(host, "genesis-waiting-blocks", "执行等待（区块）", "18000", "number");
  host.append(make("p", "form-help", "治理成员不会因填写计划而立即获得权限；链上初始化仍必须由固定原创世账户签名。"));
  void fillGenesisWallets();
}
async function fillGenesisWallets() {
  try {
    const auth = await api.authStatus(), items = auth.wallets?.map((w) => [w.id, `${w.name} · ${w.address}`]) || [];
    for (const select of document.querySelectorAll(".genesis-wallet")) syncOptions(select, items, "没有可用本机钱包");
    const area = $("genesis-governors");
    if (area && !area.value && auth.wallets?.length) area.value = auth.wallets.slice(0, 2).map((w) => w.address).join("\n");
  } catch { /* wallet panel displays the unlock error */ }
}
function parseGenesisInput() {
  const validators = [...document.querySelectorAll(".genesis-validator")].map((row) => {
    const i = Number(row.dataset.index), kind = $(`genesis-wallet-kind-${i}`).value;
    return kind === "local"
      ? { kind, walletId: $(`genesis-wallet-${i}`).value, stake: $(`genesis-stake-${i}`).value.trim() }
      : { kind, address: $(`genesis-external-address-${i}`).value.trim(), publicKey: $(`genesis-external-key-${i}`).value.trim(), stake: $(`genesis-stake-${i}`).value.trim() };
  });
  const budgets = Object.keys(fundLabels).map((name) => ({ name, amount: $(`genesis-budget-${name}`).value.trim(), recipient: $(`genesis-recipient-${name}`).value.trim() }));
  const grants = $("genesis-grants").value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [fund, account, amount, ...extra] = line.split(/[,，\t]/).map((v) => v.trim());
    if (extra.length || !fund || !account || !amount) throw new Error("初始账户余额每行必须是：预算,地址,金额。");
    return { fund, account, amount };
  });
  return { networkType: $("genesis-network-type").value, chainNumber: $("genesis-chain-number").value.trim(), initialSupply: $("genesis-initial-supply").value.trim(), validators, budgets, grants,
    governance: { members: $("genesis-governors").value.split(/\r?\n|[,，]/).map((v) => v.trim()).filter(Boolean), threshold: Number($("genesis-threshold").value), periods: { voting_blocks: Number($("genesis-voting-blocks").value), waiting_blocks: Number($("genesis-waiting-blocks").value) } } };
}
function openGenesisSign(value) { genesisDraft = value; $("genesis-sign-password").value = ""; $("genesis-sign-error").hidden = true; $("genesis-sign-dialog").showModal(); renderGenesisSign(); }
function renderGenesisSign() {
  if (!genesisDraft) return;
  $("genesis-sign-title").textContent = `验证者创世签名 · ${genesisDraft.name}`;
  $("genesis-sign-summary").textContent = `链 ID：${genesisDraft.chainId}\n创世计划摘要：${genesisDraft.planHash}\n已签名 ${genesisDraft.validators.filter((v) => v.signed).length} / ${genesisDraft.validators.length}。网络尚未写入最终创世文件。`;
  const host = $("genesis-sign-validators"); host.replaceChildren();
  for (const [i, v] of genesisDraft.validators.entries()) {
    const row = make("div", "candidate"); row.append(make("strong", "", `验证者 ${i + 1} · ${v.owner}`), make("span", "", `质押 ${v.stake} asfast · ${v.signed ? "已签名" : v.local ? "等待本机签名" : "等待外部签名"}`));
    if (!v.signed) {
      if (v.local) row.append(button("本机签名", () => void signGenesisLocal(i), "primary"));
      else row.append(button("导出签名包", () => void exportGenesis(i)), button("导入签名", () => void importGenesis(i)));
    }
    host.append(row);
  }
  $("finish-genesis-sign").disabled = genesisDraft.validators.some((v) => !v.signed);
}
async function signGenesisLocal(index) { const password = $("genesis-sign-password").value; if (!password) { $("genesis-sign-error").textContent = "请输入本机钱包解锁密码。"; $("genesis-sign-error").hidden = false; return; } await perform("正在签署创世验证者交易", async () => { genesisDraft = await api.genesisSignLocal({ id: genesisDraft.id, index, password }); $("genesis-sign-password").value = ""; renderGenesisSign(); }); }
async function exportGenesis(index) { await perform("正在导出外部签名包", () => api.genesisExport({ id: genesisDraft.id, index })); }
async function importGenesis(index) { await perform("正在导入外部签名", async () => { genesisDraft = await api.genesisImport({ id: genesisDraft.id, index }); renderGenesisSign(); }); }
function renderGenesisDrafts() {
  const host = $("genesis-drafts-list"); if (!host) return; host.replaceChildren();
  for (const d of snapshot.genesisDrafts || []) { const card = make("article", "card network-card"); card.append(make("h3", "", `${d.name} · 待完成创世签名`), make("p", "form-help", `链 ID ${d.chainId} · 已签名 ${d.validators.filter((v) => v.signed).length}/${d.validators.length} · 计划摘要 ${d.planHash}`), button("继续签名", () => openGenesisSign(d), "primary")); host.append(card); }
}
async function refresh() {
  if (polling) return;
  polling = true;
  const current = generation;
  try {
    const next = await api.status();
    if (current !== generation) return;
    snapshot = next;
    known = true;
    render();
  } catch (error) {
    if (current === generation) {
      known = false;
      message("error", error.message);
      render();
    }
  } finally {
    polling = false;
  }
}
async function perform(label, fn) {
  if (busy) return;
  busy = label;
  generation++;
  message("error", "");
  message("feedback", "");
  message("create-error", "");
  message("manage-error", "");
  render();
  try {
    await fn();
  } catch (error) {
    message(
      $("genesis-sign-dialog").open
        ? "genesis-sign-error"
        : $("create-dialog").open
        ? "create-error"
        : $("manage-dialog").open
          ? "manage-error"
          : "error",
      error.message,
    );
  } finally {
    busy = "";
    generation++;
    await refresh();
    render();
  }
}
function openCreate(kind = "normal", preset, sourceId = "") {
  if (blocked()) return;
  createKind = kind;
  cloneSource = sourceId;
  if (preset) locationChoice = preset;
  $("create-error").hidden = true;
  $("create-name").value =
    kind === "founder"
      ? "superfast 网络"
      : kind === "clone"
        ? "节点副本"
        : "普通节点";
  $("create-count").value = kind === "founder" ? 4 : 1;
  if (kind === "founder") ensureGenesisFields();
  if ($("create-password")) $("create-password").value = "";
  if ($("create-confirm")) $("create-confirm").value = "";
  $("create-dialog").showModal();
  renderCreate();
}
function renderCreate() {
  if (createKind === "founder") ensureGenesisFields();
  $("remote-deploy-choice").hidden = createKind === "founder";
  renderDeploymentTarget();
  for (const input of document.querySelectorAll('[name="create-kind"]'))
    input.checked = input.value === createKind;
  $("create-title").textContent =
    createKind === "founder"
      ? "创建创世网络"
      : createKind === "clone"
        ? "复制节点配置"
        : "新建普通节点";
  document.querySelector(".create-type").hidden = createKind === "clone";
  message(
    "clone-note",
    createKind === "clone"
      ? `来源：${nodeById(cloneSource)?.name || "已有节点"}。复用网络配置，新建身份、目录和端口，从网络同步区块。新节点作为普通节点加入，验证者资格需另行登记。`
      : "",
  );
  $("founder-fields").hidden = $("founder-note").hidden =
    createKind !== "founder";
  $("ordinary-fields").hidden = createKind !== "normal";
  $("count-label").textContent =
    createKind === "founder" ? "验证者数量" : "节点数量";
  $("create-count").min = createKind === "founder" ? "4" : "1";
  $("submit-create").textContent =
    createKind === "founder" ? "创建创世网络" : "创建节点";
  $("create-summary").textContent = "创建完成后，由你手动启动。";
  $("create-location").textContent =
    locationChoice?.path || "选择任意可写文件夹，无需提前准备节点文件";
  syncOptions(
    $("create-network-id"),
    snapshot.networks.map((n) => [n.id, n.name + " · " + n.chainId]),
    "请先创建或导入网络配置",
  );
  $("network-help").textContent = snapshot.networks.length
    ? "从网络公开配置读取创世文件和连接信息。"
    : "还没有网络配置。可导入创世主导出的文件，或选择上方「创世网络」从零组网。";
  render();
}
function renderDeploymentTarget() {
  const selector = $("create-deploy-target");
  if (!selector) return;
  const remote = selector.value === "remote";
  $("create-local-target").hidden = remote;
  $("create-on-server").hidden = !remote;
}
for (const input of document.querySelectorAll('[name="create-kind"]'))
  input.addEventListener("change", () => {
    createKind = input.value;
    $("create-count").value = createKind === "founder" ? 4 : 1;
    $("create-name").value =
      createKind === "founder" ? "superfast 网络" : "普通节点";
    if ($("create-password")) $("create-password").value = "";
    if ($("create-confirm")) $("create-confirm").value = "";
    renderCreate();
  });
function closeCreate() {
  if (blocked()) return;
  if ($("create-password")) $("create-password").value = "";
  if ($("create-confirm")) $("create-confirm").value = "";
  $("create-dialog").close();
}
$("close-create").addEventListener("click", closeCreate);
$("cancel-create").addEventListener("click", closeCreate);
$("create-dialog").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeCreate();
});
$("create-network-id").addEventListener("change", renderCreate);
$("create-deploy-target").addEventListener("change", renderDeploymentTarget);
$("create-on-server").addEventListener("click", () => {
  if (blocked()) return;
  $("create-dialog").close();
  openPage("remote");
  window.dispatchEvent(
    new CustomEvent("superfast:deploy", { detail: { sourceId: cloneSource } }),
  );
});
$("pick-location").addEventListener(
  "click",
  () =>
    void perform("选择保存位置", async () => {
      const result = await api.pickLocation();
      if (result) locationChoice = result;
      renderCreate();
    }),
);
$("import-network").addEventListener(
  "click",
  () =>
    void perform("导入网络配置", async () => {
      const id = await api.importNetwork();
      if (id) {
        snapshot = await api.status();
        renderCreate();
        $("create-network-id").value = id;
      }
    }),
);
$("create-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (blocked()) return;
  const input = {
    sourceId: cloneSource,
    name: $("create-name").value.trim(),
    count: $("create-count").valueAsNumber,
    locationToken: locationChoice?.token,
    networkId: $("create-network-id").value,
    stake: $("create-stake")?.value.trim() || "100000",
  };
  if (
    !input.name ||
    !Number.isInteger(input.count) ||
    input.count < (createKind === "founder" ? 4 : 1) ||
    input.count > 8 ||
    !locationChoice
  ) {
    message("create-error", "请填写名称、数量并选择保存位置。");
    return;
  }
  if (createKind === "founder") {
    const legacyPassword = $("create-password")?.value || "";
    if (legacyPassword) {
      if (legacyPassword.length < 12 || legacyPassword !== $("create-confirm").value) {
        message("create-error", "请设置至少 12 位的密码，并确保两次输入一致。"); return;
      }
      input.password = legacyPassword;
    } else {
    try {
      const genesis = parseGenesisInput();
      input.networkType = genesis.networkType;
      input.chainNumber = genesis.chainNumber;
      input.initialSupply = genesis.initialSupply;
      input.validators = genesis.validators;
      input.budgets = genesis.budgets;
      input.grants = genesis.grants;
      input.governance = genesis.governance;
    } catch (error) {
      message("create-error", error.message); return;
    }
    }
  }
  const founder = createKind === "founder";
  if ($("create-password")) $("create-password").value = "";
  if ($("create-confirm")) $("create-confirm").value = "";
  void perform("正在创建", async () => {
    try {
      if (founder && input.password) {
        pendingNetworkId = (await api.createNetwork(input)) || "";
      } else if (founder) {
        const draft = await api.genesisBegin(input);
        $("create-dialog").close();
        openGenesisSign(draft);
        message("feedback", "创世草稿已创建。请完成本机或外部验证者签名后再完成创世。");
        return;
      }
      if (createKind === "clone") await api.cloneNode(input);
      else {
        await api.createNodes(input);
        pendingNetworkId = input.networkId;
      }
      $("create-dialog").close();
      $("import-notice").hidden = true;
      if (founder) switchMode("founder");
      else openPage("node");
      message(
        "feedback",
        founder
          ? "创世网络已创建并校验。点击「启动网络」即可运行验证者。"
          : "节点已创建。可分别启动，也可点击「启动此网络」。",
      );
    } finally {
      input.password = "";
    }
  });
});
$("genesis-sign-form").addEventListener("submit", (e) => e.preventDefault());
$("close-genesis-sign").addEventListener("click", () => {
  $("genesis-sign-password").value = "";
  $("genesis-sign-dialog").close();
});
$("cancel-genesis-sign").addEventListener("click", () =>
  void perform("保留创世草稿", async () => {
    if (genesisDraft) await api.genesisCancel(genesisDraft.id);
    $("genesis-sign-password").value = "";
    $("genesis-sign-dialog").close();
    genesisDraft = null;
    message("feedback", "创世草稿已保留，节点文件没有删除。以后可重新创建签名计划。");
  }),
);
$("finish-genesis-sign").addEventListener("click", () =>
  void perform("正在校验并完成创世", async () => {
    if (!genesisDraft) return;
    pendingNetworkId = await api.genesisFinish(genesisDraft.id);
    $("genesis-sign-password").value = "";
    $("genesis-sign-dialog").close();
    genesisDraft = null;
    switchMode("founder");
    message("feedback", "创世文件已由全部验证者签名并校验。节点仍未启动，请在节点管理中按网络启动。");
  }),
);
async function importNodes() {
  await perform("导入节点", async () => {
    const before = new Set(snapshot.nodes.map((n) => n.id));
    const result = await api.choose();
    if (result.kind === "cancelled") return;
    openPage("node");
    $("import-notice").hidden = $("import-candidates").hidden = true;
    if (result.kind === "missing") {
      locationChoice = result.location;
      $("import-path").textContent = result.location.path;
      $("import-notice").hidden = false;
    } else if (result.kind === "candidates") {
      $("candidate-list").replaceChildren();
      for (const n of result.candidates) {
        const label = make("label", "candidate"),
          check = make("input");
        check.type = "checkbox";
        check.checked = true;
        check.value = n.token;
        label.append(check, make("span", "", n.home + " · " + n.chain));
        $("candidate-list").append(label);
      }
      $("import-candidates").hidden = false;
    } else {
      if (result.count) beforeImportedNodeIds = before;
      message(
        "feedback",
        result.count
          ? `已导入 ${result.count} 个节点。`
          : "所选节点已在列表中。",
      );
    }
  });
}
for (const id of ["import-node", "storage-import", "retry-import"])
  $(id).addEventListener("click", () => void importNodes());
$("confirm-import").addEventListener(
  "click",
  () =>
    void perform("导入选中节点", async () => {
      const before = new Set(snapshot.nodes.map((n) => n.id));
      const tokens = [
        ...$("candidate-list").querySelectorAll("input:checked"),
      ].map((e) => e.value);
      const count = await api.importSelected(tokens);
      if (count) beforeImportedNodeIds = before;
      $("import-candidates").hidden = true;
      message("feedback", `已导入 ${count} 个节点。`);
    }),
);
$("create-here").addEventListener("click", () =>
  openCreate(mode === "founder" ? "founder" : "normal", locationChoice),
);
$("dismiss-import").addEventListener("click", () => {
  $("import-notice").hidden = true;
});
for (const id of ["new-node", "empty-new", "storage-new"])
  $(id).addEventListener("click", () => openCreate("normal"));
$("empty-founder").addEventListener("click", () => {
  switchMode("founder");
  openCreate("founder");
});
$("new-network").addEventListener("click", () => openCreate("founder"));
$("node-network").addEventListener("change", () => {
  selectedNodeGroup = $("node-network").value;
  requireNetworkSelection = false;
  pendingNetworkId = "";
  beforeImportedNodeIds = null;
  renderNodes();
});
for (const [id, action, label] of [
  ["start-all", "startNodeGroup", "启动此网络"],
  ["stop-all", "stopNodeGroup", "停止此网络"],
])
  $(id).addEventListener("click", () => {
    const group = (snapshot.nodeGroups || []).find(
      (g) => g.key === selectedNodeGroup,
    );
    if (!group?.verified) return;
    const scope = { key: group.key, nodeIds: [...group.nodeIds] };
    void perform(label, () => api[action](scope));
  });
$("open-node-folder").addEventListener(
  "click",
  () =>
    void perform("打开节点目录", () =>
      api.openFolder({ kind: "node", id: settingsId }),
    ),
);
$("open-panel-folder").addEventListener(
  "click",
  () => void perform("打开面板目录", () => api.openFolder({ kind: "panel" })),
);
async function initialize() {
  const info = await api.profile();
  $("version").textContent = info.version;
  $("distribution").textContent = $("about-distribution").textContent =
    info.distribution;
  $("panel-data").textContent = info.dataDirectory;
  busy = "";
  await refresh();
}
window.addEventListener(
  "cosmos-unlocked",
  () => void initialize().catch((error) => message("error", error.message)),
);
if (window.cosmosUnlocked !== false)
  void initialize().catch((error) => message("error", error.message));
setInterval(() => {
  if (window.cosmosUnlocked !== false) return refresh();
}, 2000);
