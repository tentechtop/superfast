(() => {
  const api = window.cosmos,
    $ = (id) => document.getElementById(id),
    unit = 10n ** 18n;
  const labels = {
    send: "转账",
    self: "追加自质押",
    delegate: "委托质押",
    undelegate: "撤回委托",
    rewards: "领取委托收益",
    commission: "领取验证者佣金",
    "withdraw-address": "修改收益到账地址",
    validator: "注册验证者",
  };
  const statuses = {
    prepared: "待确认",
    submitted: "已提交 · 待链上确认",
    confirmed: "链上成功",
    failed: "链上执行失败",
    rejected: "节点拒绝",
  };
  const amount = (v) => {
    const n = BigInt(v || 0),
      d = (n % unit).toString().padStart(18, "0").replace(/0+$/, "");
    return (n / unit).toLocaleString("en-US") + (d ? "." + d : "");
  };
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const button = (label, fn, cls) => {
    const b = el("button", label, cls);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  let snapshot = null,
    nodes = [],
    auth = null,
    nodeId = "",
    busy = false,
    pendingRefresh = false,
    tab = "assets",
    quote = null,
    kind = "send",
    generation = 0;
  const dialog = el("dialog");
  dialog.id = "wallet-transaction-dialog";
  dialog.setAttribute("aria-labelledby", "finance-title");
  dialog.innerHTML =
    '<form id="finance-form"><div class="dialog-heading"><h2 id="finance-title">钱包交易</h2><button id="finance-close" type="button">取消</button></div><div class="dialog-body"><p id="finance-context" class="governance-summary"></p><div id="finance-inputs"></div><p id="finance-notice" class="inline-notice"></p><div id="finance-review" class="governance-summary" hidden></div><label id="finance-password-label" for="finance-password" hidden>软件解锁密码</label><input id="finance-password" type="password" autocomplete="current-password" hidden><p id="finance-dialog-error" class="field-error" role="alert" hidden></p></div><div class="dialog-footer"><button id="finance-back" type="button" hidden>修改</button><button id="finance-next" type="submit" class="primary">核对交易</button></div></form>';
  document.body.append(dialog);
  function error(text) {
    for (const h of [$("wallet-finance"), $("earnings-finance")]) {
      let e = h.querySelector(".finance-error");
      if (!e) {
        e = el("p", undefined, "field-error finance-error");
        e.setAttribute("role", "alert");
        h.prepend(e);
      }
      e.textContent = text;
      e.hidden = !text;
    }
  }
  async function task(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      if (dialog.open) {
        $("finance-dialog-error").textContent = e.message;
        $("finance-dialog-error").hidden = false;
      } else error(e.message);
    } finally {
      busy = false;
      $("finance-next").disabled = false;
      if(pendingRefresh && window.cosmosUnlocked) { pendingRefresh=false; void task(refresh); }
    }
  }
  async function refresh() {
    const epoch = ++generation;
    error("");
    auth = await api.authStatus();
    if (auth.locked) {
      snapshot = null;
      return;
    }
    nodes = (await api.status()).nodes;
    if (!nodes.some((n) => n.id === nodeId)) nodeId = nodes[0]?.id || "";
    if (!nodeId) {
      snapshot = null;
      render();
      return;
    }
    const value = await api.walletOverview({ nodeId, walletId: auth.activeId });
    if (epoch !== generation || !window.cosmosUnlocked) return;
    snapshot = value;
    render();
  }
  function context(host, title) {
    host.replaceChildren();
    const heading = el("div", undefined, "section-heading"),
      info = el("div");
    info.append(
      el("h2", title),
      el(
        "p",
        auth?.wallets.find((w) => w.id === auth.activeId)?.name || "当前钱包",
        "form-help",
      ),
    );
    heading.append(
      info,
      button("刷新链上数据", () => void task(refresh)),
    );
    host.append(heading);
    const empty = (headline, message, primary, primaryId, secondary, secondaryId) => {
      const card = el("div", undefined, "finance-empty"),
        icon = el("div", undefined, "finance-empty-icon"),
        actions = el("div", undefined, "actions");
      icon.innerHTML = '<svg aria-hidden="true"><use href="#icon-earnings" /></svg>';
      card.append(icon, el("h3", headline), el("p", message));
      if (primary && $(primaryId))
        actions.append(button(primary, () => $(primaryId).click(), "primary"));
      if (secondary && $(secondaryId))
        actions.append(button(secondary, () => $(secondaryId).click()));
      if (actions.children.length) card.append(actions);
      return card;
    };
    if (!auth?.wallets?.length) {
      host.append(
        empty(
          "还没有钱包",
          "先创建或恢复一个钱包，再查看余额、质押和收益。钱包只在本机保存，链上操作仍需连接节点。",
          "去钱包管理",
          "wallet-nav",
        ),
      );
      return false;
    }
    if (!nodes.length) {
      host.append(
        empty(
          "还没有可查询的节点",
          "创建或导入节点并启动后，这里会显示当前钱包的余额、质押和收益。",
          "去节点管理",
          "node-nav",
          "刷新状态",
          "earnings-nav",
        ),
      );
      return false;
    }
    const select = el("select");
    select.setAttribute("aria-label", "钱包操作网络");
    for (const n of nodes) {
      const o = el("option", `${n.name} · ${n.chainId}`);
      o.value = n.id;
      select.append(o);
    }
    select.value = nodeId;
    select.onchange = () => {
      nodeId = select.value;
      void task(refresh);
    };
    host.append(select);
    if (!snapshot) {
      host.append(
        empty(
          "节点还没有响应",
          "请先启动选中的节点，或切换到其他网络。钱包可以离线创建，余额和收益需要在线节点读取。",
          "去节点管理",
          "node-nav",
          "刷新状态",
          "earnings-nav",
        ),
      );
      return false;
    }
    host.append(
      el(
        "p",
        `网络 ${snapshot.chainId} · 已确认高度 ${snapshot.height}\n${snapshot.address}`,
        "governance-summary",
      ),
    );
    return true;
  }
  function metric(host, label, value) {
    const card = el("div", undefined, "fund-card");
    card.append(
      el("p", label, "form-help"),
      el("strong", amount(value), "fund-amount"),
      el("small", "SFAST"),
    );
    host.append(card);
  }
  function render() {
    const host = $("wallet-finance"),
      income = $("earnings-finance");
    if (context(host, "资产与交易")) {
      const metrics = el("div", undefined, "finance-metrics");
      metric(metrics, "可用余额", snapshot.spendable);
      metric(metrics, "质押中", snapshot.delegated);
      metric(metrics, "解绑中", snapshot.unbondingTotal);
      host.append(metrics);
      const nav = el("div", undefined, "settings-tabs");
      for (const [id, name] of [
        ["assets", "转账与收款"],
        ["staking", "质押与委托"],
        ["history", "交易记录"],
      ]) {
        const b = button(name, () => {
          tab = id;
          render();
        });
        b.setAttribute("aria-pressed", String(tab === id));
        nav.append(b);
      }
      host.append(nav);
      if (tab === "assets") {
        const actions = el("div", undefined, "actions");
        actions.append(
          button("转账 SFAST", () => open("send"), "primary"),
          button("复制收款地址", () => void copy(snapshot.address)),
        );
        host.append(
          actions,
          el("p", `Ethereum 地址：${snapshot.ethereum}`, "break-address"),
          el(
            "p",
            "两种地址对应本链同一账户。仅接收当前网络的原生 SFAST。",
            "form-help",
          ),
        );
      }
      if (tab === "staking") {
        const actions = el("div", undefined, "actions");
        actions.append(
          button("委托质押", () => open("delegate"), "primary"),
          button(snapshot.ownValidator ? "追加自质押" : "注册验证者", () =>
            open(snapshot.ownValidator ? "self" : "validator"),
          ),
        );
        host.append(actions);
        host.append(
          el(
            "p",
            `撤回委托需经过链上解绑期，当前约 ${Math.ceil(Number(snapshot.unbondingSeconds) / 86400)} 天；解绑中不可花费。验证者罚没也可能影响委托资产。`,
            "inline-notice",
          ),
        );
        if (!snapshot.delegations.length)
          host.append(el("p", "当前钱包还没有委托。", "empty-hint"));
        for (const d of snapshot.delegations) {
          const row = el("div", undefined, "governance-row"),
            info = el("div");
          info.append(
            el(
              "h3",
              snapshot.validators.find((v) => v.address === d.validator)
                ?.name || "验证者",
            ),
            el("p", d.validator, "break-address"),
            el(
              "p",
              `委托 ${amount(d.amount)} SFAST · 可领收益 ${amount(d.rewards)} SFAST`,
              "form-help",
            ),
          );
          row.append(
            info,
            button("撤回委托", () => open("undelegate", d.validator)),
          );
          host.append(row);
        }
        unbonding(host);
      }
      if (tab === "history") {
        host.append(
          el(
            "p",
            "本机交易包包含转账、质押与收益操作；下方可查询节点索引中的链上转入和转出。",
            "form-help",
          ),
        );
        if (!snapshot.records.length)
          host.append(el("p", "暂无本机交易记录。", "empty-hint"));
        for (const p of [...snapshot.records].reverse()) {
          const row = el("div", undefined, "governance-record");
          row.append(
            el("h3", `${labels[p.intent.action]} · ${statuses[p.status]}`),
            el(
              "p",
              `${p.intent.amount ? amount(p.intent.amount) + " SFAST · " : ""}${p.intent.recipient || p.intent.validator || ""}`,
              "break-address",
            ),
          );
          if (p.hash)
            row.append(
              el("p", p.hash, "break-address"),
              button("复制交易哈希", () => void copy(p.hash)),
            );
          if (p.error) row.append(el("p", p.error, "field-error"));
          if (p.status === "prepared")
            row.append(button("核对并提交", () => review(p)));
          if (p.status === "submitted")
            row.append(
              button(
                "查询确认结果",
                () =>
                  void task(async () => {
                    await api.walletReceipt(p.id);
                    await refresh();
                  }),
              ),
            );
          else
            row.append(
              button(
                p.status === "prepared" ? "归档过期交易" : "归档交易记录",
                () =>
                  void task(async () => {
                    await api.walletArchive(p.id);
                    await refresh();
                  }),
              ),
            );
          host.append(row);
        }
        host.append(
          el("h3", "链上收支"),
          el(
            "p",
            "包含外部转入和其他设备发出的交易；历史覆盖范围取决于当前节点的交易索引，未启用索引或已裁剪时查询可能不完整。",
            "form-help",
          ),
        );
        const list = el("div");
        host.append(list);
        let historyPage = 0;
        const more = button(
          "查询链上收支",
          () =>
            void task(async () => {
              const result = await api.walletHistory({
                nodeId,
                walletId: auth.activeId,
                page: historyPage + 1,
              });
              historyPage = result.page;
              if (!result.items.length)
                list.append(el("p", "当前页没有链上收支记录。", "empty-hint"));
              for (const tx of result.items) {
                const row = el("div", undefined, "governance-record");
                row.append(
                  el(
                    "h3",
                    `${tx.incoming ? "转入" : ""}${tx.incoming && tx.outgoing ? " / " : ""}${tx.outgoing ? "转出" : ""} · ${tx.success ? "链上成功" : "执行失败"} · 高度 ${tx.height}`,
                  ),
                  el("p", tx.hash, "break-address"),
                );
                for (const transfer of tx.transfers)
                  row.append(
                    el(
                      "p",
                      `${amount(transfer.amount)} SFAST\n${transfer.from} → ${transfer.to}`,
                      "governance-summary",
                    ),
                  );
                row.append(button("复制交易哈希", () => void copy(tx.hash)));
                list.append(row);
              }
              more.textContent = "加载更早收支";
              more.disabled = !result.hasMore;
            }),
        );
        host.append(more);
      }
    }
    if (context(income, "收益总览")) {
      const metrics = el("div", undefined, "finance-metrics");
      metric(metrics, "可领取委托收益", snapshot.rewards);
      metric(metrics, "可领取验证者佣金", snapshot.commission);
      metric(metrics, "质押中的本金", snapshot.delegated);
      income.append(metrics);
      income.append(
        el("p", `收益到账地址：${snapshot.withdrawAddress}`, "break-address"),
        button("修改收益地址", () => open("withdraw-address")),
        el(
          "p",
          "此地址由当前钱包设置，适用于该钱包的全部委托收益；如果它也是验证者账户，佣金同样领取到此地址。",
          "form-help",
        ),
        el(
          "p",
          "收益按链上实际累计额显示，不把质押本金计为收益，也不承诺固定年化。不足最小单位的尾数由链上规则处理。",
          "form-help",
        ),
      );
      if (snapshot.ownValidator) {
        const b = button("领取验证者佣金", () => open("commission"), "primary");
        b.disabled = BigInt(snapshot.commission) <= 0n;
        income.append(b);
      }
      for (const d of snapshot.delegations) {
        const row = el("div", undefined, "governance-row"),
          text = el("div");
        text.append(
          el(
            "h3",
            snapshot.validators.find((v) => v.address === d.validator)?.name ||
              "验证者",
          ),
          el("p", d.validator, "break-address"),
          el("p", amount(d.rewards) + " SFAST", "fund-amount"),
        );
        const b = button("领取收益", () => open("rewards", d.validator));
        b.disabled = BigInt(d.rewards) <= 0n;
        row.append(text, b);
        income.append(row);
      }
      if (!snapshot.delegations.length && !snapshot.ownValidator)
        income.append(
          el(
            "p",
            "当前钱包没有链上质押收益。运行节点本身不会把验证者收益归属到新建钱包；需要选择实际质押或验证者归属的钱包。",
            "empty-hint",
          ),
        );
      unbonding(income);
    }
  }
  function unbonding(host) {
    host.append(el("h3", "解绑进度"));
    if (!snapshot.unbonding.length)
      host.append(el("p", "没有正在解绑的委托。", "form-help"));
    for (const u of snapshot.unbonding)
      host.append(
        el(
          "p",
          `${amount(u.amount)} SFAST · 预计完成 ${new Date(u.completionTime).toLocaleString()}\n${u.validator}\n实际按链上完成时间处理；停块时可能延后。`,
          "governance-summary",
        ),
      );
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      error("复制失败，请手动复制完整公开地址或交易哈希。");
    }
  }
  function field(id, label, value = "", type = "text") {
    const l = el("label", label),
      i = el("input");
    i.id = id;
    i.value = value;
    i.type = type;
    l.htmlFor = id;
    $("finance-inputs").append(l, i);
    return i;
  }
  function selector(id, label, items, selected) {
    $("finance-inputs").append(el("label", label));
    const s = el("select");
    s.id = id;
    s.setAttribute("aria-label", label);
    for (const [value, text] of items) {
      const o = el("option", text);
      o.value = value;
      s.append(o);
    }
    if (selected) s.value = selected;
    $("finance-inputs").append(s);
    return s;
  }
  function open(action, validator) {
    if (!snapshot) return;
    kind = action;
    quote = null;
    $("finance-title").textContent = labels[action];
    $("finance-context").textContent =
      `网络 ${snapshot.chainId}\n钱包 ${snapshot.address}\n可用 ${amount(snapshot.spendable)} SFAST`;
    $("finance-inputs").replaceChildren();
    $("finance-dialog-error").hidden = true;
    if (action === "send")
      field("finance-recipient", "完整收款地址（superfast / 0x）");
    if (action === "withdraw-address")
      field("finance-recipient", "新的收益到账地址（superfast / 0x）", snapshot.withdrawAddress);
    if (["delegate", "undelegate", "rewards"].includes(action))
      selector(
        "finance-validator",
        "目标验证者",
        snapshot.validators
          .filter((v) => action !== "delegate" || (!v.jailed && v.status === 3))
          .map((v) => [v.address, `${v.name} · ${v.address}`]),
        validator,
      );
    if (
      ["send", "self", "delegate", "undelegate", "validator"].includes(action)
    )
      field("finance-amount", "金额（SFAST）");
    if (action === "validator") {
      selector(
        "finance-validator-node",
        "用于签署区块的普通节点",
        nodes
          .filter(
            (n) => n.chainId === snapshot.chainId && n.role !== "validator" &&
              (!snapshot.genesisSHA256 || n.networkKey === `genesis:${snapshot.genesisSHA256}`),
          )
          .map((n) => [n.id, n.name]),
      );
      field("finance-moniker", "验证者名称");
      field("finance-min-self", "最小自质押（SFAST）", "1");
      field("finance-commission", "佣金比例（%）", "10");
      field("finance-max-commission", "最高佣金（%，注册后不可提高）", "20");
      field("finance-max-change", "每日最大调整（%）", "1");
    }
    $("finance-notice").textContent =
      action === "undelegate"
        ? `撤回后进入链上解绑期（约 ${Math.ceil(Number(snapshot.unbondingSeconds) / 86400)} 天），到账前不能转账。`
        : action === "validator"
          ? "保持节点在线并保护其独立共识身份。链上注册成功后，是否进入活跃集合取决于质押及链上规则。"
          : action === "self"
            ? "向当前钱包拥有的已注册验证者追加自质押。"
            : action === "withdraw-address"
              ? "此交易由当前钱包签名，修改后该钱包的全部委托收益和验证者佣金使用同一个到账地址。请核对新地址。"
            : action === "rewards" || action === "commission"
              ? `收益按实际链上余额领取至 ${snapshot.withdrawAddress}；不动用质押本金。`
              : "核对网络、地址、金额和手续费后，再输入软件密码签名。";
    edit();
    dialog.showModal();
  }
  function edit() {
    quote = null;
    $("finance-review").hidden = true;
    $("finance-inputs").hidden = false;
    $("finance-password-label").hidden = $("finance-password").hidden = true;
    $("finance-password").value = "";
    $("finance-back").hidden = true;
    $("finance-next").textContent = "核对交易";
  }
  function review(p) {
    quote = p;
    kind = p.intent.action;
    $("finance-title").textContent = "确认" + labels[kind];
    $("finance-inputs").hidden = true;
    $("finance-review").hidden = false;
    $("finance-review").textContent =
      `网络：${p.chainId}\n操作：${labels[kind]}\n付款钱包：${p.intent.sender}\n${p.intent.previousRecipient ? "原收益地址：" + p.intent.previousRecipient + "\n" : ""}${p.intent.recipient ? "到账地址：" + p.intent.recipient + "\n" : ""}${p.intent.validator ? "验证者：" + p.intent.validator + "\n" : ""}${p.intent.amount ? "金额：" + amount(p.intent.amount) + " SFAST\n" : ""}${kind === "validator" ? `节点：${p.intent.validatorNodeId}\n共识公钥：${p.intent.consensusKey}\n名称：${p.intent.moniker}\n最小自质押：${amount(p.intent.minSelf)} SFAST\n佣金：${amount(BigInt(p.intent.rate) * 100n)}% · 上限 ${amount(BigInt(p.intent.maxRate) * 100n)}% · 每日调整 ${amount(BigInt(p.intent.maxChangeRate) * 100n)}%\n` : ""}手续费：${amount(p.fee)} SFAST\n有效至高度：${p.timeoutHeight}`;
    $("finance-password-label").hidden = $("finance-password").hidden = false;
    $("finance-password").value = "";
    $("finance-back").hidden = false;
    $("finance-next").textContent = "确认签名并提交";
    if (!dialog.open) dialog.showModal();
  }
  $("finance-back").onclick = edit;
  $("finance-close").onclick = () => {
    if (!busy) {
      $("finance-password").value = "";
      dialog.close();
    }
  };
  dialog.addEventListener("cancel", (e) => {
    if (busy) e.preventDefault();
    $("finance-password").value = "";
  });
  $("finance-form").onsubmit = (e) => {
    e.preventDefault();
    void task(async () => {
      $("finance-next").disabled = true;
      $("finance-dialog-error").hidden = true;
      if (quote) {
        const password = $("finance-password").value;
        $("finance-password").value = "";
        const result = await api.walletSubmit({ id: quote.id, password });
        dialog.close();
        tab = "history";
        await refresh();
        if (result.status === "submitted")
          error(
            "交易已提交，等待链上确认。请在交易记录中查询结果，勿重复发送。",
          );
        return;
      }
      const v = { nodeId, walletId: auth.activeId, action: kind };
      const mapping = {
        recipient: "finance-recipient",
        validator: "finance-validator",
        amount: "finance-amount",
        validatorNodeId: "finance-validator-node",
        moniker: "finance-moniker",
        minSelf: "finance-min-self",
        commission: "finance-commission",
        maxCommission: "finance-max-commission",
        maxChange: "finance-max-change",
      };
      for (const [key, id] of Object.entries(mapping))
        if ($(id)) v[key] = $(id).value.trim();
      review(await api.walletPrepare(v));
    });
  };
  for (const id of ["wallet-nav", "earnings-nav"])
    $(id).addEventListener("click", () => void task(refresh));
  window.addEventListener("cosmos-wallet-changed", () =>
    queueMicrotask(() => {
      generation++;
      snapshot = null;
      if (!window.cosmosUnlocked) {
        $("wallet-finance").replaceChildren();
        $("earnings-finance").replaceChildren();
        $("finance-password").value = "";
        quote = null;
        return;
      }
      if (!$("page-wallets").hidden || !$("page-earnings").hidden) {
        if(busy)pendingRefresh=true;
        else void task(refresh);
      }
    }),
  );
  window.addEventListener("cosmos-nodes-changed", () => {
    snapshot = null;
  });
})();
