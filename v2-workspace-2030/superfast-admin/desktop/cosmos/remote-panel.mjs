(() => {
  const api = window.cosmos,
    $ = (id) => document.getElementById(id);
  let data = { servers: [], containers: [] },
    containers = [],
    busy = false,
    loading = false;
  const selected = () =>
    data.servers.find((s) => s.id === $("remote-server").value);
  const message = (id, text) => {
    $(id).textContent = text;
    $(id).hidden = !text;
    if (id === "remote-progress")
      for (const dialog of [
        "server-dialog",
        "reserve-dialog",
        "deploy-dialog",
      ]) {
        let line = $(dialog).querySelector(".remote-modal-progress");
        if (!line) {
          line = document.createElement("p");
          line.className = "remote-modal-progress inline-notice";
          line.setAttribute("role", "status");
          $(dialog).append(line);
        }
        line.textContent = text;
        line.hidden = !text;
      }
  };
  function options(element, values, empty) {
    const old = element.value;
    element.replaceChildren();
    for (const [id, text] of values.length ? values : [["", empty]]) {
      const e = document.createElement("option");
      e.value = id;
      e.textContent = text;
      element.append(e);
    }
    if (values.some(([id]) => id === old)) element.value = old;
  }
  function controls() {
    for (const form of [
      "server-form",
      "reserve-form",
      "deploy-form",
      "connect-server-form",
    ])
      for (const e of $(form).querySelectorAll("input,select,button,textarea"))
        e.disabled = busy;
    for (const id of [
      "add-server",
      "refresh-containers",
      "reserve-container",
      "open-deploy",
      "remote-server",
    ])
      $(id).disabled = busy;
    $("refresh-containers").disabled = busy || !selected()?.connected;
    $("reserve-container").disabled = busy || !selected()?.connected;
    $("open-deploy").disabled = busy || !data.servers.length;
    $("submit-deploy").disabled =
      busy || !$("deploy-container").value || !$("deploy-source").value;
  }
  async function task(label, fn, errorId = "remote-error") {
    if (busy) return;
    busy = true;
    controls();
    message(errorId, "");
    message("remote-progress", label);
    try {
      await fn();
      await refresh();
    } catch (e) {
      message(errorId, e.message);
    } finally {
      busy = false;
      controls();
      message("remote-progress", "");
    }
  }
  async function refresh() {
    data = await api.remoteStatus();
    const hasServers = data.servers.length > 0;
    $("remote-empty").hidden = hasServers;
    $("remote-target-card").hidden = !hasServers;
    $("remote-container-card").hidden = !hasServers;
    options(
      $("remote-server"),
      data.servers.map((s) => [s.id, `${s.name} · ${s.host} · ${s.os}`]),
      "尚未添加服务器",
    );
    const s = selected();
    $("server-state").textContent = s
      ? `${s.connected ? "已连接" : "未连接"} · ${s.host}:${s.port} · ${s.username}`
      : "尚未添加服务器";
    if (data.progress) message("remote-progress", data.progress);
    controls();
  }
  async function inventory() {
    if (!selected()?.connected) {
      containers = [];
      renderContainers();
      return;
    }
    containers = await api.remoteInventory(selected().id);
    renderContainers();
  }
  function action(label, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = () => void task(label, fn);
    return b;
  }
  function renderContainers() {
    $("container-list").replaceChildren();
    $("container-empty").hidden = containers.length > 0;
    $("container-empty").textContent = selected()?.connected
      ? "此服务器没有容器，可先新建空节点容器。"
      : "连接服务器后获取容器列表。";
    for (const c of containers) {
      const row = document.createElement("div");
      row.className = "container-row";
      const text = document.createElement("div"),
        title = document.createElement("strong"),
        detail = document.createElement("p");
      title.textContent = c.name;
      detail.className = "form-help";
      detail.textContent = `${c.status} · ${c.deployable ? "可部署" : c.managed ? "节点容器" : "其他应用容器（只读）"}`;
      text.append(title, detail);
      const actions = document.createElement("div");
      actions.className = "actions";
      const record = data.containers.find((n) => n.id === c.id);
      if (record)
        actions.append(
          action("删除", async () =>
            window.openNodeDelete(c.id, { remote: true, done: inventory }),
          ),
        );
      if (record?.phase === "incomplete")
        detail.textContent += " · 部署未完成，数据已保留，请使用新的空容器重试";
      if (c.deployable)
        actions.append(action("部署", async () => openDeploy("", c.id)));
      if (record?.phase === "deployed") {
        for (const [key, label] of c.state === "running"
          ? [
              ["restart", "重启"],
              ["stop", "停止"],
            ]
          : [["start", "启动"]])
          actions.append(
            action(label, async () => {
              await api.remoteAction({ id: c.id, action: key });
              await inventory();
            }),
          );
        actions.append(
          action("日志", async () => {
            const logs = await api.remoteLogs(c.id);
            $("remote-log-title").textContent = c.name + " · 最近日志";
            $("remote-log-output").textContent = logs || "暂无日志";
            $("remote-log-card").hidden = false;
          }),
        );
      }
      row.append(text, actions);
      $("container-list").append(row);
    }
  }
  for (const button of document.querySelectorAll("[data-close]"))
    button.onclick = () => {
      if (!busy) {
        $(button.dataset.close).close();
        $("server-password").value = "";
      }
    };
  for (const id of ["server-dialog", "reserve-dialog", "deploy-dialog"])
    $(id).addEventListener("cancel", (e) => {
      if (busy) e.preventDefault();
      else $("server-password").value = "";
    });
  $("add-server").onclick = () => {
    message("server-form-error", "");
    $("server-password").value = "";
    $("server-dialog").showModal();
  };
  $("remote-empty-add").onclick = () => $("add-server").click();
  $("server-form").onsubmit = (e) => {
    e.preventDefault();
    const value = {
      name: $("server-name").value,
      host: $("server-host").value,
      port: $("server-port").valueAsNumber,
      os: $("server-os").value,
      username: $("server-user").value,
      password: $("server-password").value,
      remember: $("server-remember").checked,
    };
    $("server-password").value = "";
    void task(
      "正在连接 SSH 并检查 Docker",
      async () => {
        try {
          const id = await api.remoteAdd(value);
          await refresh();
          $("remote-server").value = id;
          $("server-dialog").close();
          await inventory();
          message("remote-feedback", "服务器已添加，可以准备容器并部署节点。");
        } finally {
          value.password = "";
        }
      },
      "server-form-error",
    );
  };
  $("connect-server-form").onsubmit = (e) => {
    e.preventDefault();
    const value = {
      id: selected()?.id,
      password: $("reconnect-password").value,
    };
    $("reconnect-password").value = "";
    void task("正在连接服务器", async () => {
      try {
        await api.remoteConnect(value);
        await refresh();
        await inventory();
      } finally {
        value.password = "";
      }
    });
  };
  $("remote-server").onchange = () =>
    void task("读取容器", async () => {
      await refresh();
      await inventory();
    });
  $("refresh-containers").onclick = () => void task("读取容器", inventory);
  $("reserve-container").onclick = () => {
    if (!selected()?.connected) return;
    $("reserve-target").textContent = "服务器：" + selected().name;
    message("reserve-error", "");
    $("reserve-dialog").showModal();
  };
  $("reserve-form").onsubmit = (e) => {
    e.preventDefault();
    const value = {
      serverId: selected()?.id,
      name: $("container-name").value,
      port: $("container-port").valueAsNumber,
    };
    void task(
      "正在创建空节点容器",
      async () => {
        await api.remoteReserve(value);
        $("reserve-dialog").close();
        await refresh();
        await inventory();
        message("remote-feedback", "空容器已准备好，点击部署选择网络来源。");
      },
      "reserve-error",
    );
  };
  async function deployOptions() {
    const id = $("deploy-server").value,
      s = data.servers.find((s) => s.id === id);
    const list = s?.connected ? await api.remoteInventory(id) : [];
    options(
      $("deploy-container"),
      list.filter((c) => c.deployable).map((c) => [c.id, c.name]),
      s?.connected
        ? "没有可部署的空容器，请先新建"
        : "请先在服务器页连接此服务器",
    );
    $("deploy-summary").textContent = s
      ? "目标服务器：" + s.name
      : "先添加服务器";
    controls();
  }
  async function openDeploy(sourceId = "", containerId = "") {
    await refresh();
    const nodes = (await api.status()).nodes;
    options(
      $("deploy-server"),
      data.servers.map((s) => [s.id, s.name + " · " + s.host]),
      "请先添加服务器",
    );
    if (selected()) $("deploy-server").value = selected().id;
    options(
      $("deploy-source"),
      nodes.map((n) => [n.id, n.name + " · " + n.chainId]),
      "请先创建或导入来源节点",
    );
    if (sourceId) $("deploy-source").value = sourceId;
    await deployOptions();
    if (containerId) $("deploy-container").value = containerId;
    message("deploy-error", "");
    $("deploy-dialog").showModal();
    controls();
  }
  $("open-deploy").onclick = () =>
    void task("读取部署目标", () => openDeploy());
  window.addEventListener(
    "superfast:deploy",
    (e) => void task("读取部署目标", () => openDeploy(e.detail?.sourceId)),
  );
  $("deploy-server").onchange = () =>
    void task("读取容器", deployOptions, "deploy-error");
  $("deploy-source").onchange = $("deploy-container").onchange = controls;
  $("deploy-form").onsubmit = (e) => {
    e.preventDefault();
    const value = {
      containerId: $("deploy-container").value,
      sourceId: $("deploy-source").value,
      peers: $("deploy-peers").value,
    };
    void task(
      "正在部署节点",
      async () => {
        await api.remoteDeploy(value);
        $("remote-server").value = $("deploy-server").value;
        $("deploy-dialog").close();
        await refresh();
        await inventory();
        message(
          "remote-feedback",
          "节点已部署。点击容器旁的启动按钮开始运行。",
        );
      },
      "deploy-error",
    );
  };
  $("close-remote-log").onclick = () => {
    $("remote-log-card").hidden = true;
  };
  $("remote-nav").addEventListener(
    "click",
    () =>
      void task("读取服务器", async () => {
        await refresh();
        await inventory();
      }),
  );
  setInterval(async () => {
    if (window.cosmosUnlocked === false || loading || $("page-remote").hidden)
      return;
    loading = true;
    try {
      await refresh();
      if (!busy) await inventory();
    } catch (e) {
      message("remote-error", e.message);
    } finally {
      loading = false;
    }
  }, 5000);
})();
