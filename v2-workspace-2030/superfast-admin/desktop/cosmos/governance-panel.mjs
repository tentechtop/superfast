(() => {
  const labels = {
    "configure-governance": "治理初始化",
    "activate-governance": "启用高度治理",
    propose: "发布提案",
    vote: "投票",
    "cancel-proposal": "撤回提案",
    "execute-proposal": "执行提案",
    "assign-beneficiary": "受益人绑定",
    "release-budget": "预算拨付",
    "claim-vested": "领取已解锁收益",
    members: "成员与门槛变更",
    periods: "治理期限变更",
    opinion: "意见征集",
  };
  const statuses = {
    voting: "投票中",
    passed: "已通过",
    rejected: "未通过",
    cancelled: "已撤回",
    executed: "已执行",
    invalidated: "成员变更后失效",
  };
  const fundNames = {
    community: "社区",
    airdrop: "空投",
    ecosystem: "生态",
    network: "网络",
    team: "团队",
    founder: "创始人",
    operations: "运营",
    liquidity: "流动性",
  };
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const btn = (text, click, cls) => {
    const e = el("button", text, cls);
    e.type = "button";
    e.onclick = click;
    return e;
  };
  const units = (amount) => {
    const n = BigInt(amount || 0),
      whole = n / 1000000000000000000n,
      decimal = (n % 1000000000000000000n)
        .toString()
        .padStart(18, "0")
        .replace(/0+$/, "");
    return whole.toLocaleString("en-US") + (decimal ? "." + decimal : "");
  };
  const toUnits = (value) => {
    if (!/^(0|[1-9]\d{0,40})(\.\d{1,18})?$/.test(value))
      throw new Error("金额须为非负数，最多 18 位小数。");
    const [a, b = ""] = value.split(".");
    return (
      BigInt(a) * 1000000000000000000n +
      BigInt(b.padEnd(18, "0"))
    ).toString();
  };
  const summary = (i) => {
    if (i.kind)
      return [
        i.title,
        labels[i.kind],
        i.reason,
        i.fund ? `预算：${fundNames[i.fund]}` : "",
        i.recipient ? `完整收款地址：${i.recipient}` : "",
        i.amount ? `金额：${units(i.amount)} SFAST` : "",
        i.governors
          ? `新成员：\n${i.governors.join("\n")}\n门槛：${i.threshold}`
          : "",
        i.periods
          ? `新期限：投票 ${i.periods.voting_blocks} 块 / 等待 ${i.periods.waiting_blocks} 块`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    if (i.voting_blocks)
      return `投票 ${i.voting_blocks} 块 / 等待 ${i.waiting_blocks} 块`;
    return `提案 #${i.id} · 治理版本 ${i.version}${i.choice ? " · " + { yes: "同意", no: "反对", abstain: "弃权" }[i.choice] : ""}`;
  };
  window.governanceActionLabel = (a) => labels[a] || a;
  window.governanceIntentSummary = summary;
  window.governanceAmount = units;
  window.createGovernancePanel = ({ api, load, task, auth }) => {
    let data = null,
      tab = "overview",
      filter = "all",
      kindFilter = "all",
      draftId = "",
      selectedProposal = null;
    const me = () =>
      auth().wallets?.find((w) => w.id === auth().activeId)?.address;
    const member = () => Boolean(data?.governors.includes(me()));
    const run = (fn) => void task(fn, "governance-error");
    const root = $("page-governance"),
      init = $("governance-init-form").closest("article"),
      bind = $("governance-bind-form").closest("article"),
      records = $("governance-records").closest("article"),
      overview = $("governance-chain").closest("article");
    const emptyState = el("div", undefined, "finance-empty governance-empty");
    const emptyIcon = el("div", undefined, "finance-empty-icon");
    emptyIcon.innerHTML = '<svg aria-hidden="true"><use href="#icon-settings" /></svg>';
    emptyState.append(
      emptyIcon,
      el("h3", "还没有可治理的网络"),
      el(
        "p",
        "先创建或导入节点，并启动一个网络。选择网络后，这里会显示治理规则、提案、成员和资金。",
      ),
      btn("去节点管理", () => $("node-nav")?.click(), "primary"),
    );
    root.insertBefore(emptyState, overview);
    emptyState.hidden = true;
    init.querySelector("h2").textContent = "初始化治理";
    bind.hidden = true; // Binding is a structured proposal in the funds tab.
    const periods = el("div", undefined, "form-grid");
    for (const [id, label, value] of [
      ["init-voting-blocks", "投票区块数", 120000],
      ["init-waiting-blocks", "执行等待区块数", 18000],
    ]) {
      const l = el("label", label),
        input = el("input");
      input.id = id;
      input.type = "number";
      input.min = "1";
      input.max = "10000000";
      input.step = "1";
      input.value = value;
      l.append(input);
      periods.append(l);
    }
    $("prepare-governance").before(periods);
    const role = el("p", undefined, "inline-notice"),
      legacyNotice = el("p", undefined, "inline-notice"),
      nav = el("div", undefined, "settings-tabs governance-tabs");
    nav.setAttribute("role", "tablist");
    nav.setAttribute("aria-label", "治理中心");
    const host = el("div");
    root.insertBefore(role, overview);
    root.insertBefore(legacyNotice, overview);
    root.insertBefore(nav, overview);
    root.insertBefore(host, records);
    role.hidden = true;
    legacyNotice.hidden = true;
    nav.hidden = true;
    host.hidden = true;
    overview.hidden = true;
    init.hidden = true;
    records.hidden = true;
    const importPending = btn("导入待签交易", () =>
        run(async () => {
          if (!data) throw new Error("请先选择在线节点并刷新网络状态。");
          await api.governanceReceive(data.nodeId);
          await load();
          records.scrollIntoView({ block: "start" });
        }),
      );
    importPending.hidden = true;
    $("refresh-governance").before(importPending);
    for (const [id, label] of [
      ["overview", "总览"],
      ["proposals", "提案"],
      ["members", "成员"],
      ["funds", "资金"],
      ["history", "记录"],
    ]) {
      const b = btn(label, () => {
        tab = id;
        render(data);
      });
      b.dataset.govTab = id;
      b.setAttribute("role", "tab");
      nav.append(b);
    }
    const editor = el("dialog");
    editor.id = "proposal-editor";
    editor.setAttribute("aria-labelledby", "proposal-title-heading");
    editor.innerHTML =
      '<form id="proposal-editor-form"><div class="dialog-heading"><h2 id="proposal-title-heading">新建提案</h2><button type="button" id="close-proposal-editor">关闭</button></div><div class="dialog-body"><p id="proposal-editor-error" class="field-error" role="alert" hidden></p><label for="proposal-kind">提案类型</label><select id="proposal-kind"></select><label for="proposal-title">标题</label><input id="proposal-title" maxlength="100" required><label for="proposal-reason">提案原因</label><textarea id="proposal-reason" rows="3" maxlength="1500" required></textarea><div id="proposal-fields"></div><p id="proposal-period-note" class="inline-notice"></p><div id="proposal-preview" class="notice neutral governance-summary" hidden></div></div><div class="dialog-footer"><button type="button" id="save-proposal-draft">保存草稿</button><button type="button" id="preview-proposal">预览内容</button><button type="submit" class="primary">准备发布交易</button></div></form>';
    document.body.append(editor);
    const details = el("dialog");
    details.id = "proposal-details";
    details.setAttribute("aria-label", "提案详情");
    document.body.append(details);
    for (const kind of [
      "opinion",
      "release-budget",
      "assign-beneficiary",
      "members",
      "periods",
    ]) {
      const o = el("option", labels[kind]);
      o.value = kind;
      $("proposal-kind").append(o);
    }
    $("close-proposal-editor").onclick = () => editor.close();
    const field = (
      id,
      label,
      value = "",
      type = "text",
      parent = $("proposal-fields"),
    ) => {
      const l = el("label", label),
        i = el(type === "textarea" ? "textarea" : "input");
      i.id = id;
      i.value = value;
      if (type !== "textarea") i.type = type;
      else i.rows = 4;
      l.htmlFor = id;
      parent.append(l, i);
      return i;
    };
    function fields(seed = {}) {
      $("proposal-fields").replaceChildren();
      $("proposal-preview").hidden = true;
      const kind = $("proposal-kind").value;
      if (["release-budget", "assign-beneficiary"].includes(kind)) {
        const l = el("label", "资金用途"),
          s = el("select");
        s.id = "intent-fund";
        l.htmlFor = s.id;
        for (const [name, title] of Object.entries(fundNames)) {
          if (
            ["founder", "team"].includes(name) !==
            (kind === "assign-beneficiary")
          )
            continue;
          const o = el("option", title);
          o.value = name;
          s.append(o);
        }
        $("proposal-fields").append(l, s);
        if (seed.fund) s.value = seed.fund;
        field(
          "intent-recipient",
          "完整收款 / 受益人地址",
          seed.recipient || "",
        );
        if (kind === "release-budget")
          field(
            "intent-amount",
            "金额（SFAST，最多 18 位小数）",
            seed.amount ? units(seed.amount).replaceAll(",", "") : "",
          );
      }
      if (kind === "members") {
        field(
          "intent-members",
          "变更后的完整成员名单（每行一个地址）",
          (seed.governors || data.governors).join("\n"),
          "textarea",
        );
        field(
          "intent-threshold",
          "新的通过与执行门槛",
          seed.threshold || data.threshold,
          "number",
        );
        $("proposal-fields").append(
          el(
            "p",
            `当前门槛 ${data.threshold} / ${data.governors.length}。新名单须由当前成员批准；生效后旧版本未执行提案失效。`,
            "form-help",
          ),
        );
      }
      if (kind === "periods") {
        field(
          "intent-voting",
          "新投票区块数",
          seed.periods?.voting_blocks || data.governance.periods.voting_blocks,
          "number",
        );
        field(
          "intent-waiting",
          "新执行等待区块数",
          seed.periods?.waiting_blocks ||
            data.governance.periods.waiting_blocks,
          "number",
        );
      }
    }
    $("proposal-kind").onchange = () => fields();
    function readIntent() {
      const i = {
        kind: $("proposal-kind").value,
        title: $("proposal-title").value.trim(),
        reason: $("proposal-reason").value.trim(),
      };
      if (!i.title || !i.reason) throw new Error("请填写标题与原因。");
      if ($("intent-fund")) {
        i.fund = $("intent-fund").value;
        i.recipient = $("intent-recipient").value.trim();
      }
      if ($("intent-amount"))
        i.amount = toUnits($("intent-amount").value.trim());
      if (i.kind === "members") {
        i.governors = $("intent-members")
          .value.split(/[\s,]+/)
          .filter(Boolean);
        i.threshold = Number($("intent-threshold").value);
      }
      if (i.kind === "periods")
        i.periods = {
          voting_blocks: Number($("intent-voting").value),
          waiting_blocks: Number($("intent-waiting").value),
        };
      return i;
    }
    function editorTask(fn) {
      void task(fn, "proposal-editor-error");
    }
    function openEditor(seed = {}, id = "") {
      if (!member() || !data.governance) return;
      draftId = id;
      $("proposal-title").value = seed.title || "";
      $("proposal-reason").value = seed.reason || "";
      $("proposal-kind").value = seed.kind || "opinion";
      fields(seed);
      $("proposal-editor-error").hidden = true;
      $("proposal-period-note").textContent =
        `本提案采用当前链上规则：投票 ${data.governance.periods.voting_blocks} 块，通过后等待 ${data.governance.periods.waiting_blocks} 块。发布后内容冻结。`;
      editor.showModal();
    }
    $("preview-proposal").onclick = () =>
      editorTask(async () => {
        $("proposal-preview").textContent = summary(readIntent());
        $("proposal-preview").hidden = false;
      });
    $("save-proposal-draft").onclick = () =>
      editorTask(async () => {
        await api.governanceDraft({
          nodeId: data.nodeId,
          id: draftId,
          intent: readIntent(),
        });
        editor.close();
        await load();
      });
    $("proposal-editor-form").onsubmit = (e) => {
      e.preventDefault();
      editorTask(async () => {
        await api.governancePrepare({
          nodeId: data.nodeId,
          action: "propose",
          signer: me(),
          intent: readIntent(),
        });
        editor.close();
        await load();
        records.scrollIntoView({ block: "start", behavior: "smooth" });
      });
    };
    async function prepare(value) {
      await api.governancePrepare({ nodeId: data.nodeId, ...value });
      details.close();
      await load();
      records.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    function showProposal(p) {
      selectedProposal = p;
      details.replaceChildren();
      const heading = el("div", undefined, "dialog-heading"),
        body = el("div", undefined, "dialog-body"),
        footer = el("div", undefined, "dialog-footer");
      heading.append(
        el("h2", `#${p.id} · ${p.intent.title}`),
        btn("关闭", () => details.close()),
      );
      body.append(
        el("p", `${statuses[p.status]} · 治理版本 ${p.version}`, "eyebrow"),
        el("p", summary(p.intent), "governance-summary"),
        el("p", `发起人：${p.proposer}`, "break-address"),
        el(
          "p",
          `发布高度 ${p.height} · 截止高度 ${p.deadline} · 等待 ${p.periods.waiting_blocks} 块`,
          "form-help",
        ),
      );
      if (p.execute_height)
        body.append(
          el(
            "p",
            `通过高度 ${p.passed_height} · 最早执行高度 ${p.execute_height}`,
            "inline-notice",
          ),
        );
      if (p.intent.kind === "members")
        body.append(
          el("h3", "变更前的成员与门槛"),
          el(
            "p",
            `${p.threshold} / ${p.governors.length}\n${p.governors.join("\n")}`,
            "governance-summary",
          ),
        );
      if (p.intent.kind === "periods")
        body.append(
          el(
            "p",
            `此提案沿用原期限：投票 ${p.periods.voting_blocks} 块，等待 ${p.periods.waiting_blocks} 块；新期限只影响后续发布的提案。`,
            "form-help",
          ),
        );
      const timeline = data.events.filter(
        (e) => String(e.proposal_id) === String(p.id),
      );
      if (timeline.length) {
        body.append(el("h3", "已加载的链上时间线"));
        for (const e of timeline)
          body.append(
            el(
              "p",
              `高度 ${e.height} · ${labels[e.action] || e.action}\n${e.hash}`,
              "governance-summary",
            ),
          );
      }
      body.append(
        el(
          "h3",
          `投票记录 · ${p.votes.filter((v) => v.choice === "yes").length} / ${p.threshold} 同意`,
        ),
      );
      for (const a of p.governors) {
        const v = p.votes.find((v) => v.member === a);
        body.append(
          el(
            "p",
            `${a} · ${v ? { yes: "同意", no: "反对", abstain: "弃权" }[v.choice] + " · 高度 " + v.height : "未投票"}`,
            "break-address",
          ),
        );
      }
      if (
        member() &&
        p.status === "voting" &&
        !p.votes.some((v) => v.member === me())
      )
        for (const [choice, label] of [
          ["yes", "同意"],
          ["no", "反对"],
          ["abstain", "弃权"],
        ])
          footer.append(
            btn("准备投票：" + label, () =>
              run(() =>
                prepare({
                  action: "vote",
                  proposalId: p.id,
                  signer: me(),
                  choice,
                }),
              ),
            ),
          );
      if (p.status === "voting" && p.proposer === me() && !p.votes.length)
        footer.append(
          btn("撤回提案", () =>
            run(() =>
              prepare({
                action: "cancel-proposal",
                proposalId: p.id,
                signer: me(),
              }),
            ),
          ),
        );
      if (member() && p.status === "passed") {
        const signatures = el("div", undefined, "candidate-list");
        body.append(
          el("h3", "执行交易签名者"),
          el(
            "p",
            "勾选达到门槛的成员。第一位勾选成员支付手续费；投票记录不代替执行签名。",
            "form-help",
          ),
          signatures,
        );
        for (const a of data.governors) {
          const l = el("label"),
            c = el("input");
          c.type = "checkbox";
          c.value = a;
          c.checked = auth().wallets.some((w) => w.address === a);
          l.append(c, el("span", a, "break-address"));
          signatures.append(l);
        }
        const execute = btn(
          "准备执行交易",
          () =>
            run(() =>
              prepare({
                action: "execute-proposal",
                proposalId: p.id,
                signers: [...signatures.querySelectorAll("input:checked")].map(
                  (x) => x.value,
                ),
              }),
            ),
          "primary",
        );
        execute.disabled = BigInt(data.height) < BigInt(p.execute_height);
        footer.append(execute);
        if (execute.disabled)
          body.append(
            el(
              "p",
              `还需 ${BigInt(p.execute_height) - BigInt(data.height)} 个区块。停块时等待不会减少。`,
              "form-help",
            ),
          );
      }
      if (member())
        footer.append(
          btn("复制为新草稿", () => {
            details.close();
            openEditor(p.intent);
          }),
        );
      details.append(heading, body, footer);
      details.showModal();
    }
    function render(current) {
      data = current;
      if (!data) return;
      emptyState.hidden = true;
      role.hidden = false;
      nav.hidden = false;
      host.hidden = false;
      importPending.hidden = false;
      overview.hidden = tab !== "overview";
      role.textContent = `当前钱包：${me() || "未选择"} · ${member() ? "治理成员" : data.authority === me() ? "原创世授权账户" : "普通钱包 · 只读"}`;
      legacyNotice.hidden = !data.unassignedLegacy;
      legacyNotice.textContent = data.unassignedLegacy
        ? `有 ${data.unassignedLegacy} 条旧草稿或备注只记录了链 ID；同 ID 存在不同创世文件，暂未归入任何网络，原数据仍保留。`
        : "";
      for (const b of nav.children) {
        b.setAttribute("aria-selected", String(b.dataset.govTab === tab));
        b.tabIndex = b.dataset.govTab === tab ? 0 : -1;
      }
      init.hidden = tab !== "overview" || Boolean(data.governors.length);
      bind.hidden = true;
      records.hidden = false;
      host.replaceChildren();
      const section = el("article", undefined, "card settings-card");
      host.append(section);
      if (tab === "overview") {
        section.append(el("h2", "治理规则"));
        if (data.governance) {
          section.append(
            el(
              "p",
              `治理版本 ${data.governance.version} · 投票 ${data.governance.periods.voting_blocks} 块 · 执行等待 ${data.governance.periods.waiting_blocks} 块`,
              "governance-metric",
            ),
            el(
              "p",
              "成员一人一票，不可改票；达到门槛提前通过。发布块不计入投票，截止块仍可投票。执行需要再次多签并手动提交。",
              "form-help",
            ),
          );
          const b = btn("申请调整治理期限", () =>
            openEditor({ kind: "periods" }),
          );
          b.disabled = !member();
          section.append(b);
        } else if (data.governors.length) {
          section.append(
            el(
              "p",
              "此网络已有旧版治理。先同步升级全部验证者核心，再由现任成员共同签署启用交易。启用不会重设成员、预算或受益人。",
              "inline-notice",
            ),
          );
          const p = el("div", undefined, "form-grid");
          section.append(p);
          field("activate-voting", "投票区块数", 120000, "number", p);
          field("activate-waiting", "执行等待区块数", 18000, "number", p);
          const checks = el("div", undefined, "candidate-list");
          section.append(checks);
          for (const a of data.governors) {
            const l = el("label"),
              c = el("input");
            c.type = "checkbox";
            c.value = a;
            l.append(c, el("span", a, "break-address"));
            checks.append(l);
          }
          const b = btn(
            "准备启用高度治理",
            () =>
              run(() =>
                prepare({
                  action: "activate-governance",
                  periods: {
                    voting_blocks: Number($("activate-voting").value),
                    waiting_blocks: Number($("activate-waiting").value),
                  },
                  signers: [...checks.querySelectorAll("input:checked")].map(
                    (c) => c.value,
                  ),
                }),
              ),
            "primary",
          );
          b.disabled = !member();
          section.append(b);
        } else
          section.append(
            el(
              "p",
              "请先完成上方初始化。新钱包和创世主模式本身都不授予链上权限。",
              "form-help",
            ),
          );
      }
      if (tab === "proposals") {
        const head = el("div", undefined, "section-heading"),
          newButton = btn("新建提案", () => openEditor(), "primary");
        newButton.disabled = !member() || !data.governance;
        head.append(el("h2", "治理提案"), newButton);
        section.append(head);
        const select = el("select");
        select.setAttribute("aria-label", "筛选提案");
        for (const [v, l] of [
          ["all", "全部状态"],
          ["mine", "我参与的"],
          ...Object.entries(statuses),
        ]) {
          const o = el("option", l);
          o.value = v;
          select.append(o);
        }
        select.value = filter;
        select.onchange = () => {
          filter = select.value;
          render(data);
        };
        section.append(select);
        const typeSelect = el("select");
        typeSelect.setAttribute("aria-label", "提案类型筛选");
        for (const k of [
          "all",
          "opinion",
          "release-budget",
          "assign-beneficiary",
          "members",
          "periods",
        ]) {
          const option = el("option", k === "all" ? "全部类型" : labels[k]);
          option.value = k;
          typeSelect.append(option);
        }
        typeSelect.value = kindFilter;
        typeSelect.onchange = () => {
          kindFilter = typeSelect.value;
          render(data);
        };
        section.append(typeSelect);
        const proposals = data.proposals.filter(
          (p) =>
            (kindFilter === "all" || p.intent.kind === kindFilter) &&
            (filter === "all" ||
              (filter === "mine" &&
                (p.proposer === me() ||
                  p.votes.some((v) => v.member === me()))) ||
              p.status === filter),
        );
        if (!proposals.length)
          section.append(
            el("p", "当前查询页没有符合条件的提案。", "empty-hint"),
          );
        for (const p of proposals) {
          const r = el("div", undefined, "governance-row"),
            info = el("div");
          const remaining =
            BigInt(p.deadline) > BigInt(data.height)
              ? BigInt(p.deadline) - BigInt(data.height)
              : 0n;
          info.append(
            el("h3", `#${p.id} ${p.intent.title}`),
            el(
              "p",
              `${labels[p.intent.kind]} · ${statuses[p.status]} · ${p.votes.filter((v) => v.choice === "yes").length}/${p.threshold} 同意`,
              "form-help",
            ),
            el(
              "p",
              `截止高度 ${p.deadline}${p.status === "voting" ? " · 剩余 " + remaining + " 块" : ""}`,
              "form-help",
            ),
          );
          if (p.status === "voting")
            info.append(
              el(
                "p",
                data.estimatedBlockMillis
                  ? `按最近已确认区块估算约 ${(Number(remaining * BigInt(data.estimatedBlockMillis)) / 3600000).toFixed(1)} 小时；实际以高度为准`
                  : "预计时长：等待新的出块样本；停块时高度不变。",
                "form-help",
              ),
            );
          r.append(
            info,
            btn("查看提案", () => showProposal(p)),
          );
          section.append(r);
        }
        if (data.nextProposal !== "0")
          section.append(
            btn("加载更早提案", () =>
              run(async () => {
                const page = await api.governanceState({
                  nodeId: data.nodeId,
                  beforeProposal: data.nextProposal,
                });
                data = {
                  ...data,
                  proposals: [...data.proposals, ...page.proposals],
                  nextProposal: page.nextProposal,
                };
                render(data);
              }),
            ),
          );
        section.append(el("h3", "本机草稿"));
        for (const d of data.drafts || []) {
          const row = el("div", undefined, "governance-row");
          row.append(
            el("span", d.intent.title),
            btn("编辑", () => openEditor(d.intent, d.id)),
            btn("删除草稿", () =>
              run(async () => {
                await api.governanceDraft({
                  nodeId: data.nodeId,
                  id: d.id,
                  remove: true,
                });
                await load();
              }),
            ),
          );
          section.append(row);
        }
      }
      if (tab === "members") {
        section.append(
          el("h2", `成员 · ${data.threshold} / ${data.governors.length} 门槛`),
        );
        for (const a of data.governors) {
          section.append(
            el(
              "p",
              `${auth().wallets.find((w) => w.address === a)?.name || "外部成员"}${a === me() ? " · 当前钱包" : ""}\n${a}`,
              "member-address",
            ),
          );
          const row = el("div", undefined, "actions"),
            note = el("input");
          note.value =
            data.memberNotes?.find((n) => n.address === a)?.name || "";
          note.maxLength = 40;
          note.placeholder = "本机备注，不改变链上身份";
          note.setAttribute("aria-label", "成员本机备注 " + a);
          row.append(
            note,
            btn("保存备注", () =>
              run(async () => {
                await api.governanceMemberNote({
                  nodeId: data.nodeId,
                  address: a,
                  name: note.value,
                });
                await load();
              }),
            ),
          );
          section.append(row);
        }
        const b = btn(
          "增加 / 移除 / 替换成员或调整门槛",
          () => openEditor({ kind: "members" }),
          "primary",
        );
        b.disabled = !member() || !data.governance;
        section.append(
          b,
          el(
            "p",
            "新名单生效前，全部权限仍由原成员及原门槛控制。成员变更后，旧版本未执行提案和签名失效。",
            "form-help",
          ),
        );
      }
      if (tab === "funds") {
        section.append(
          el("h2", "八用途预算"),
          el(
            "p",
            "提案通过不会冻结预算，执行时重新核验可用余额。",
            "form-help",
          ),
        );
        const grid = el("div", undefined, "fund-grid");
        section.append(grid);
        for (const f of data.funds) {
          const card = el("div", undefined, "fund-card"),
            actions = el("div", undefined, "actions");
          card.append(
            el("h3", fundNames[f.name]),
            el(
              "strong",
              units(BigInt(f.allocation) - BigInt(f.spent)) + " SFAST",
              "fund-amount",
            ),
            el(
              "p",
              `总额 ${units(f.allocation)} · 已支出 ${units(f.spent)}`,
              "form-help",
            ),
          );
          if (["team", "founder"].includes(f.name)) {
            const unlockAt = BigInt(data.genesisMillis) + 31536000000n;
            const completeAt = unlockAt + 94608000000n;
            const date = (value) => {
              const time = Number(value);
              return Number.isSafeInteger(time) &&
                Math.abs(time) <= 8640000000000000
                ? new Date(time)
                    .toISOString()
                    .replace("T", " ")
                    .replace(".000Z", " UTC")
                : "超出日期显示范围";
            };
            card.append(
              el(
                "p",
                BigInt(data.chainMillis) < unlockAt
                  ? `开始线性解锁：${date(unlockAt)}`
                  : BigInt(data.chainMillis) < completeAt
                    ? `正随链上时间持续解锁；全部解锁：${date(completeAt)}`
                    : "已全部解锁",
                "form-help",
              ),
            );
            card.append(
              el("p", f.beneficiary || "尚未绑定受益人", "break-address"),
            );
            if (!f.beneficiary) {
              const b = btn("申请绑定受益人", () =>
                openEditor({ kind: "assign-beneficiary", fund: f.name }),
              );
              b.disabled = !member() || !data.governance;
              actions.append(b);
            } else {
              let elapsed =
                BigInt(data.chainMillis) -
                BigInt(data.genesisMillis) -
                31536000000n;
              elapsed =
                elapsed < 0n
                  ? 0n
                  : elapsed > 94608000000n
                    ? 94608000000n
                    : elapsed;
              const unlocked = (BigInt(f.allocation) * elapsed) / 94608000000n,
                available = unlocked - BigInt(f.spent);
              card.append(
                el(
                  "p",
                  `已解锁 ${units(unlocked)} · 可领取 ${units(available > 0n ? available : 0n)} SFAST`,
                  "form-help",
                ),
                el(
                  "p",
                  "创世后锁定 365 天，再按链上时间线性释放 1095 天。绑定不重置时间。",
                  "form-help",
                ),
              );
              const amount = el("input");
              amount.setAttribute(
                "aria-label",
                fundNames[f.name] + "领取金额 SFAST",
              );
              amount.placeholder = "领取金额（SFAST）";
              amount.disabled = me() !== f.beneficiary;
              actions.append(amount);
              const b = btn("准备领取", () =>
                run(() =>
                  prepare({
                    action: "claim-vested",
                    fund: f.name,
                    signer: me(),
                    amount: toUnits(amount.value.trim()),
                  }),
                ),
              );
              b.disabled = me() !== f.beneficiary || available <= 0n;
              actions.append(
                btn("全部可领取", () => {
                  amount.value = units(
                    available > 0n ? available : 0n,
                  ).replaceAll(",", "");
                }),
                b,
              );
            }
          } else {
            const pending = data.proposals.filter(
              (p) =>
                p.intent.fund === f.name &&
                ["voting", "passed"].includes(p.status),
            );
            card.append(
              el(
                "p",
                `已加载提案中待处理申请 ${pending.length} 项；不占用预算。`,
                "form-help",
              ),
            );
            const b = btn("申请预算拨付", () =>
              openEditor({ kind: "release-budget", fund: f.name }),
            );
            b.disabled = !member() || !data.governance;
            actions.append(b);
          }
          card.append(actions);
          grid.append(card);
        }
      }
      if (tab === "history") {
        section.append(
          el("h2", "链上治理记录"),
          el(
            "p",
            `覆盖范围：高度治理启用后（起始高度 ${data.governance?.activated_height || "—"}），共 ${data.governance?.event_count || 0} 条事件。更早旧版操作未纳入此索引。`,
            "form-help",
          ),
          btn("导出公开记录", () =>
            run(() => api.governanceHistoryExport(data.nodeId)),
          ),
        );
        const search = el("input");
        search.placeholder = "筛选操作、提案编号、地址或交易哈希";
        search.setAttribute("aria-label", "筛选治理记录");
        const list = el("div");
        section.append(search, list);
        const show = () => {
          list.replaceChildren();
          for (const e of data.events.filter((e) =>
            JSON.stringify(e)
              .toLowerCase()
              .includes(search.value.toLowerCase()),
          )) {
            const r = el("div", undefined, "governance-record");
            r.append(
              el("h3", `${labels[e.action] || e.action} · 高度 ${e.height}`),
              el(
                "p",
                `提案 ${e.proposal_id || "—"} · 交易 ${e.hash}`,
                "break-address",
              ),
              el("p", (e.signers || []).join("\n"), "break-address"),
            );
            const detail = el("details"),
              title = el("summary", "查看公开交易内容");
            detail.append(
              title,
              el(
                "pre",
                JSON.stringify(e.detail || e, null, 2),
                "governance-summary",
              ),
            );
            r.append(
              detail,
              btn("复制交易哈希", async () => {
                try {
                  await navigator.clipboard.writeText(e.hash);
                } catch {
                  run(() => {
                    throw new Error("复制失败，请从上方完整交易哈希手动复制。");
                  });
                }
              }),
            );
            list.append(r);
          }
        };
        search.oninput = show;
        show();
        if (data.nextEvent !== "0")
          section.append(
            btn("加载更早记录", () =>
              run(async () => {
                const page = await api.governanceState({
                  nodeId: data.nodeId,
                  beforeEvent: data.nextEvent,
                });
                data = {
                  ...data,
                  events: [...data.events, ...page.events],
                  nextEvent: page.nextEvent,
                };
                render(data);
              }),
            ),
          );
      }
    }
    nav.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const buttons = [...nav.children],
        i = buttons.findIndex((b) => b.dataset.govTab === tab),
        next =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
                buttons.length;
      buttons[next].click();
      buttons[next].focus();
    });
    function empty() {
      data = null;
      emptyState.hidden = false;
      role.hidden = true;
      legacyNotice.hidden = true;
      nav.hidden = true;
      host.hidden = true;
      importPending.hidden = true;
      overview.hidden = true;
      init.hidden = true;
      bind.hidden = true;
      records.hidden = true;
    }
    return { render, empty };
  };
})();
