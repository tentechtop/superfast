(() => {
  window.cosmosUnlocked = false;
  const api = window.cosmos,
    $ = (id) => document.getElementById(id);
  let auth = { initialized: false, locked: true },
    busy = false,
    draft = null,
    restoring = false,
    sensitive = null,
    hideTimer,
    draftTimer,
    session = 0,
    gov = null;
  const say = (id, text) => {
    $(id).textContent = text;
    $(id).hidden = !text;
  };
  function clearSecrets() {
    clearTimeout(draftTimer);
    for (const e of document.querySelectorAll(
      'input[type="password"],#wallet-restore-words',
    ))
      e.value = "";
    $("new-wallet-words").replaceChildren();
    $("wallet-confirm-fields").replaceChildren();
    hideBackup();
    draft = null;
  }
  function hideBackup() {
    clearTimeout(hideTimer);
    $("backup-wallet-words").replaceChildren();
    $("backup-wallet-words").hidden = true;
    $("backup-wallet-note").hidden = true;
  }
  function state(value) {
    const wasLocked = !window.cosmosUnlocked;
    auth = value;
    window.dispatchEvent(new Event("cosmos-wallet-changed"));
    window.cosmosUnlocked = !value.locked;
    document.body.classList.toggle("app-locked", value.locked);
    $("auth-screen").hidden = !value.locked;
    $("unlock-form").hidden = !value.initialized;
    $("first-wallet").hidden = value.initialized;
    $("auth-description").textContent = value.initialized
      ? "输入软件密码，解锁本机钱包与节点管理。"
      : "首次使用，请创建或恢复第一个钱包，并设置软件密码。";
    if (value.locked) {
      clearSecrets();
      for (const d of document.querySelectorAll("dialog[open]")) d.close();
      $("wallet-list").replaceChildren();
      $("governance-records").replaceChildren();
      gov = null;
    } else {
      renderWallets();
      if (wasLocked) window.dispatchEvent(new Event("cosmos-unlocked"));
    }
  }
  async function task(fn, error = "wallet-error") {
    if (busy) return;
    busy = true;
    say(error, "");
    const controls = [
      ...document.querySelectorAll(
        "#auth-screen button,#wallet-dialog button,#wallet-sensitive-dialog button,#page-wallets button,#page-governance button",
      ),
    ];
    const disabled = controls.map((e) => e.disabled);
    controls.forEach((e) => (e.disabled = true));
    try {
      await fn();
    } catch (e) {
      say(error, e.message);
    } finally {
      busy = false;
      controls.forEach((e, i) => {
        if (e.isConnected) e.disabled = disabled[i];
      });
      if (window.cosmosUnlocked) renderWallets();
      $("prepare-governance").disabled = !gov || Boolean(gov.governors.length);
      $("prepare-founder").disabled =
        !gov || !gov.governors.length || Boolean(gov.founder.beneficiary);
    }
  }
  function element(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function button(label, fn) {
    const b = element("button", label);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function options(id, items, empty) {
    const old = $(id).value;
    $(id).replaceChildren();
    for (const [value, label] of items.length ? items : [["", empty]]) {
      const o = element("option", label);
      o.value = value;
      $(id).append(o);
    }
    if (items.some(([v]) => v === old)) $(id).value = old;
  }
  function renderWallets() {
    if (auth.locked) return;
    $("wallet-list").replaceChildren();
    for (const w of auth.wallets) {
      const card = element("article", undefined, "card wallet-card"),
        active = w.id === auth.activeId;
      card.append(
        element("h3", w.name + (active ? " · 当前钱包" : "")),
        element("p", w.address, "break-address"),
        element("p", w.ethereum, "break-address form-help"),
      );
      const actions = element("div", undefined, "actions");
      const select = button(
        "设为当前",
        () => void task(async () => state(await api.walletSelect(w.id))),
      );
      select.disabled = active;
      actions.append(
        select,
        button("备份助记词", () => openSensitive("backup", w.id)),
      );
      card.append(actions);
      $("wallet-list").append(card);
    }
    options(
      "founder-wallet",
      auth.wallets.map((w) => [
        w.id,
        w.name + " · " + w.address.slice(0, 16) + "…",
      ]),
      "尚无钱包",
    );
    if (!$("founder-address").value) {
      $("founder-wallet").value = auth.activeId;
      $("founder-address").value =
        auth.wallets.find((w) => w.id === auth.activeId)?.address || "";
    }
  }
  function openWallet(restore) {
    restoring = restore;
    draft = null;
    clearSecrets();
    $("wallet-dialog-title").textContent = restore
      ? "恢复助记词钱包"
      : "创建助记词钱包";
    $("wallet-create-form").hidden = false;
    $("wallet-backup-step").hidden = true;
    $("wallet-password-fields").hidden = auth.initialized;
    $("wallet-create-fields").hidden = restore;
    $("wallet-restore-fields").hidden = !restore;
    $("wallet-create-submit").textContent = restore
      ? "恢复并保存钱包"
      : "生成助记词";
    say("wallet-dialog-error", "");
    $("wallet-dialog").showModal();
  }
  for (const id of ["first-create", "add-wallet"])
    $(id).onclick = () => openWallet(false);
  for (const id of ["first-restore", "restore-wallet"])
    $(id).onclick = () => openWallet(true);
  async function closeWallet() {
    if (busy) return;
    clearSecrets();
    $("wallet-dialog").close();
    await api.authCancel();
  }
  $("close-wallet").onclick = () => void closeWallet();
  $("wallet-dialog").addEventListener("cancel", (e) => {
    e.preventDefault();
    void closeWallet();
  });
  $("wallet-create-form").onsubmit = (e) => {
    e.preventDefault();
    void task(async () => {
      const epoch = session;
      const value = {
        name: $("wallet-name").value,
        count: Number($("wallet-word-count").value),
        password: $("wallet-password").value,
        words: $("wallet-restore-words").value,
      };
      try {
        if (
          !auth.initialized &&
          value.password !== $("wallet-password-repeat").value
        )
          throw new Error("两次软件密码不一致。");
        if (restoring) {
          const result = await api.authRestore(value);
          if (epoch !== session) return;
          clearSecrets();
          $("wallet-dialog").close();
          state(result);
        } else {
          draft = await api.authBegin(value);
          if (epoch !== session) {
            draft.words = [];
            draft = null;
            return;
          }
          $("wallet-create-form").hidden = true;
          $("wallet-backup-step").hidden = false;
          $("new-wallet-words").replaceChildren(
            ...draft.words.map((w) => element("li", w)),
          );
          $("new-wallet-address").textContent = draft.address;
          $("wallet-confirm-fields").replaceChildren(
            ...draft.indices.map((n, i) => {
              const label = element("label", "第 " + (n + 1) + " 个单词"),
                select = element("select");
              select.id = "confirm-word-" + i;
              select.autocomplete = "off";
              const placeholder = element("option", "请选择候选词");
              placeholder.value = "";
              select.append(placeholder);
              for (const [index, word] of draft.words.entries()) {
                const option = element("option", `${index + 1}. ${word}`);
                option.value = word;
                select.append(option);
              }
              label.append(select);
              return label;
            }),
          );
          draft.words = [];
          draftTimer = setTimeout(() => {
            clearSecrets();
            $("wallet-dialog").close();
            void api.authCancel();
            say("auth-error", "助记词草稿已过期，请重新创建。");
          }, 300000);
        }
      } finally {
        value.password = "";
        value.words = "";
        $("wallet-password").value =
          $("wallet-password-repeat").value =
          $("wallet-restore-words").value =
            "";
      }
    }, "wallet-dialog-error");
  };
  $("confirm-wallet").onclick = () =>
    void task(async () => {
      const epoch = session;
      if (!draft) throw new Error("请重新生成助记词。");
      const result = await api.authConfirm({
        token: draft.token,
        answers: [0, 1, 2].map((i) => $("confirm-word-" + i).value),
      });
      if (epoch !== session) return;
      clearSecrets();
      $("wallet-dialog").close();
      state(result);
    }, "wallet-dialog-error");
  $("unlock-form").onsubmit = (e) => {
    e.preventDefault();
    const password = $("unlock-password").value;
    $("unlock-password").value = "";
    const epoch = session;
    void task(async () => {
      const result = await api.authUnlock({ password });
      if (epoch === session) state(result);
    }, "auth-error");
  };
  $("lock-app").onclick = () => {
    session++;
    state({ initialized: auth.initialized, locked: true });
    void api
      .authLock()
      .then(state)
      .catch((e) => say("auth-error", e.message));
  };
  api.onLocked(() => {
    session++;
    state({ initialized: auth.initialized, locked: true });
  });
  function openSensitive(kind, id) {
    sensitive = { kind, id };
    hideBackup();
    $("sensitive-password").value = "";
    $("wallet-sensitive-form").hidden = false;
    $("sensitive-title").textContent =
      kind === "backup" ? "备份助记词" : "确认本机治理钱包签名";
    say("sensitive-error", "");
    $("wallet-sensitive-dialog").showModal();
  }
  function closeSensitive() {
    hideBackup();
    $("sensitive-password").value = "";
    sensitive = null;
    $("wallet-sensitive-dialog").close();
  }
  $("close-sensitive").onclick = closeSensitive;
  $("wallet-sensitive-dialog").addEventListener("cancel", () => {
    hideBackup();
    $("sensitive-password").value = "";
  });
  window.addEventListener("blur", hideBackup);
  $("wallet-sensitive-form").onsubmit = (e) => {
    e.preventDefault();
    const password = $("sensitive-password").value;
    $("sensitive-password").value = "";
    void task(async () => {
      if (sensitive.kind === "backup") {
        const epoch = session;
        const result = await api.walletBackup({ id: sensitive.id, password });
        if (epoch !== session || !window.cosmosUnlocked) {
          result.words = [];
          return;
        }
        $("backup-wallet-words").replaceChildren(
          ...result.words.map((w) => element("li", w)),
        );
        result.words = [];
        $("backup-wallet-words").hidden = false;
        $("backup-wallet-note").hidden = false;
        $("wallet-sensitive-form").hidden = true;
        hideTimer = setTimeout(closeSensitive, 60000);
      } else {
        await api.governanceSign({ id: sensitive.id, password });
        closeSensitive();
        await loadGovernance();
      }
    }, "sensitive-error");
  };
  $("change-password-form").onsubmit = (e) => {
    e.preventDefault();
    const oldPassword = $("old-password").value,
      newPassword = $("new-password").value,
      repeat = $("repeat-password").value;
    $("old-password").value =
      $("new-password").value =
      $("repeat-password").value =
        "";
    void task(async () => {
      if (newPassword !== repeat) throw new Error("两次新密码不一致。");
      await api.walletPassword({ oldPassword, newPassword });
      say("wallet-feedback", "软件密码已更改，钱包地址保持不变。");
    });
  };
  $("wallet-nav").addEventListener(
    "click",
    () => void task(async () => state(await api.authStatus())),
  );
  async function loadGovernance() {
    gov = null;
    $("prepare-governance").disabled = $("prepare-founder").disabled = true;
    const nodes = (await api.status()).nodes;
    options(
      "governance-node",
      nodes.map((n) => [n.id, n.name + " · " + n.chainId]),
      "尚无节点",
    );
    $("governance-node").disabled = !nodes.length;
    if (!nodes.length) {
      $("governance-chain").textContent = "请先创建或导入节点，并启动一个网络。";
      $("governance-authority").textContent = "—";
      $("governance-members").textContent = "—";
      $("governance-beneficiary").textContent = "—";
      $("governance-records").replaceChildren();
      governanceUI.empty();
      return;
    }
    $("governance-node").disabled = false;
    const id = $("governance-node").value;
    const data = await api.governanceState(id);
    if (!window.cosmosUnlocked || $("governance-node").value !== id) return;
    gov = data;
    $("governance-chain").textContent =
      data.chainId + " · 区块高度 " + data.height;
    $("governance-authority").textContent = data.authority;
    $("governance-members").textContent = data.governors.length
      ? `${data.threshold} / ${data.governors.length} 个签名（已初始化）`
      : "尚未初始化";
    $("governance-beneficiary").textContent =
      data.founder.beneficiary || "尚未绑定";
    $("prepare-governance").disabled = Boolean(data.governors.length);
    $("prepare-founder").disabled =
      !data.governors.length || Boolean(data.founder.beneficiary);
    $("governance-signers").replaceChildren(
      ...data.governors.map((a) => {
        const label = element("label"),
          check = element("input");
        check.type = "checkbox";
        check.value = a;
        check.checked = auth.wallets.some((w) => w.address === a);
        label.append(check, element("span", a, "break-address"));
        return label;
      }),
    );
    renderRecords(data.records);
    governanceUI.render(data);
  }
  const labels = {
    prepared: "等待签名 / 提交",
    submitted: "已提交，等待链上确认",
    confirmed: "链上执行成功",
    failed: "链上执行失败",
    rejected: "节点拒绝",
  };
  function renderRecords(records) {
    $("governance-records").replaceChildren();
    for (const p of [...records].reverse()) {
      const row = element("div", undefined, "governance-record"),
        title = window.governanceActionLabel(p.action);
      row.append(
        element("h3", title + " · " + labels[p.status]),
        element("p", "网络：" + p.chainId),
        element(
          "p",
          p.action === "configure-governance"
            ? `门槛 ${p.threshold} / ${p.governors.length}\n${p.governors.join("\n")}`
            : "收益钱包：" + p.recipient,
        ),
        element(
          "p",
          "签名：" +
            p.signers.filter((s) => s.signed).length +
            " / " +
            p.signers.length +
            " · 手续费 0.001 SFAST · 过期高度 " +
            p.timeoutHeight,
          "form-help",
        ),
      );
      if (p.intent || p.payload)
        row.append(
          element(
            "p",
            window.governanceIntentSummary(p.intent || p.payload),
            "governance-summary",
          ),
        );
      if (p.amount)
        row.append(
          element(
            "p",
            window.governanceAmount(p.amount) + " SFAST · " + p.fund,
          ),
        );
      for (const s of p.signers)
        row.append(
          element(
            "p",
            (s.signed ? "已签名 · " : "待签名 · ") + s.address,
            "form-help break-address",
          ),
        );
      if (p.hash)
        row.append(element("p", "交易哈希：" + p.hash, "break-address"));
      if (p.error) row.append(element("p", p.error, "field-error"));
      const actions = element("div", undefined, "actions");
      if (p.status === "prepared") {
        actions.append(
          button("本机钱包签名", () => openSensitive("sign", p.id)),
          button(
            "导出签名文件",
            () =>
              void task(() => api.governanceExport(p.id), "governance-error"),
          ),
          button(
            "导入外部签名",
            () =>
              void task(async () => {
                await api.governanceImport(p.id);
                await loadGovernance();
              }, "governance-error"),
          ),
        );
        const submit = button(
          "提交链上交易",
          () =>
            void task(async () => {
              await api.governanceSubmit(p.id);
              await loadGovernance();
            }, "governance-error"),
        );
        submit.disabled = p.signers.some((s) => !s.signed);
        actions.append(submit);
      } else if (p.status === "submitted")
        actions.append(
          button(
            "查询确认结果",
            () =>
              void task(async () => {
                await api.governanceReceipt(p.id);
                await loadGovernance();
              }, "governance-error"),
          ),
        );
      if (p.status !== "submitted")
        actions.append(
          button(
            p.status === "prepared" ? "归档过期交易包" : "归档交易包",
            () =>
              void task(async () => {
                await api.governanceArchive(p.id);
                await loadGovernance();
              }, "governance-error"),
          ),
        );
      row.append(actions);
      $("governance-records").append(row);
    }
  }
  function refreshGovernance() {
    void task(loadGovernance, "governance-error");
  }
  $("governance-nav").addEventListener("click", refreshGovernance);
  $("refresh-governance").onclick = refreshGovernance;
  $("governance-node").onchange = refreshGovernance;
  $("use-local-governors").onclick = () => {
    $("governors").value = (auth.wallets || [])
      .map((w) => w.address)
      .join("\n");
  };
  $("founder-wallet").onchange = () => {
    $("founder-address").value =
      auth.wallets.find((w) => w.id === $("founder-wallet").value)?.address ||
      "";
  };
  $("governance-init-form").onsubmit = (e) => {
    e.preventDefault();
    void task(async () => {
      await api.governancePrepare({
        nodeId: $("governance-node").value,
        action: "configure-governance",
        governors: $("governors")
          .value.split(/[\s,]+/)
          .filter(Boolean),
        threshold: Number($("governance-threshold").value),
        periods: {
          voting_blocks: Number($("init-voting-blocks").value),
          waiting_blocks: Number($("init-waiting-blocks").value),
        },
      });
      await loadGovernance();
    }, "governance-error");
  };
  $("governance-bind-form").onsubmit = (e) => {
    e.preventDefault();
    void task(async () => {
      await api.governancePrepare({
        nodeId: $("governance-node").value,
        action: "assign-beneficiary",
        recipient: $("founder-address").value.trim(),
        signers: [
          ...$("governance-signers").querySelectorAll("input:checked"),
        ].map((e) => e.value),
      });
      await loadGovernance();
    }, "governance-error");
  };
  const governanceUI = window.createGovernancePanel({
    api,
    load: loadGovernance,
    task,
    auth: () => auth,
  });
  setInterval(() => {
    if (
      window.cosmosUnlocked &&
      !$("page-governance").hidden &&
      !busy &&
      !document.querySelector("dialog[open]") &&
      !document.activeElement?.matches("input,textarea,select,button")
    )
      void task(loadGovernance, "governance-error");
  }, 5000);
  void task(async () => state(await api.authStatus()), "auth-error");
})();
