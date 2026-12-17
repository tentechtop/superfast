(() => {
  const api = window.cosmos,
    $ = (id) => document.getElementById(id);
  const dialog = document.createElement("dialog");
  dialog.id = "delete-dialog";
  dialog.setAttribute("aria-labelledby", "delete-title");
  dialog.innerHTML =
    '<form id="delete-form"><div class="dialog-heading"><h2 id="delete-title">删除节点</h2><button type="button" id="cancel-delete">取消</button></div><div class="dialog-body"><p id="delete-target" class="governance-summary"></p><div class="delete-options"><label><input type="radio" name="delete-mode" value="record" checked><span>仅移除管理记录<small>保留节点身份、配置、账本和日志。外部进程继续运行，以后可重新导入。</small></span></label><label><input type="radio" name="delete-mode" value="data"><span>删除节点及数据<small>永久删除该节点的专属目录或容器数据卷。此操作不可恢复，也不会退还链上质押。</small></span></label></div><p id="delete-protection" class="inline-notice"></p><div id="delete-confirm-fields" hidden><p class="notice error">请先备份需要保留的身份和数据。无法核验验证者退出状态时，面板会阻止删除。</p><label for="delete-name">输入完整节点名称</label><input id="delete-name" autocomplete="off"><label for="delete-password">软件解锁密码</label><input id="delete-password" type="password" autocomplete="current-password"></div><p id="delete-error" class="field-error" role="alert" hidden></p><p id="delete-progress" class="inline-notice" role="status" hidden></p></div><div class="dialog-footer"><span>软件钱包、其他节点及独立备份不在清理范围内。</span><button id="submit-delete" type="submit" class="danger">移除记录</button></div></form>';
  document.body.append(dialog);
  const result = document.createElement("dialog");
  result.setAttribute("aria-label", "节点删除结果");
  result.innerHTML =
    '<div class="dialog-heading"><h2>操作已完成</h2></div><div class="dialog-body"><p class="governance-summary"></p></div><div class="dialog-footer"><button type="button">完成</button></div>';
  result.querySelector("button").onclick = () => result.close();
  document.body.append(result);
  let target = null,
    remote = false,
    busy = false,
    done = () => {};
  function mode() {
    return dialog.querySelector('[name="delete-mode"]:checked').value;
  }
  function render() {
    const destructive = mode() === "data";
    $("delete-confirm-fields").hidden = !destructive;
    $("submit-delete").textContent = destructive
      ? "永久删除节点及数据"
      : "移除记录";
    $("submit-delete").disabled =
      busy || (destructive && Boolean(target?.reason));
    $("delete-protection").textContent = destructive
      ? target?.reason ||
        "先核验目录 / 容器归属和验证者状态，再安全停机，最后删除专属数据。"
      : target?.owned
        ? "此节点由面板运行，确认后会先安全停止再移除记录。"
        : "只取消本面板的管理记录。";
  }
  function close() {
    if (busy) return;
    $("delete-password").value = "";
    dialog.close();
  }
  $("cancel-delete").onclick = close;
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener("change", render);
  window.openNodeDelete = async (id, options = {}) => {
    remote = Boolean(options.remote);
    done = options.done || (() => {});
    target = remote
      ? await api.remoteDeletePreview(id)
      : await api.deletePreview(id);
    $("delete-target").textContent =
      target.name +
      "\n" +
      target.home +
      (target.task ? "\n上次删除未完成，可在相同目标上重试。" : "");
    $("delete-name").value = $("delete-password").value = "";
    $("delete-error").hidden = $("delete-progress").hidden = true;
    dialog.querySelector('[value="record"]').checked = true;
    render();
    dialog.showModal();
  };
  $("delete-form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const value = {
      id: target.id,
      mode: mode(),
      name: $("delete-name").value,
      password: $("delete-password").value,
    };
    $("delete-password").value = "";
    $("delete-error").hidden = true;
    $("delete-progress").textContent = "正在核验并处理，请等待安全停机完成…";
    $("delete-progress").hidden = false;
    render();
    try {
      await (remote ? api.remoteDelete(value) : api.deleteNode(value));
      dialog.close();
      await done();
      window.dispatchEvent(new Event("cosmos-nodes-changed"));
      result.querySelector("p").textContent =
        value.mode === "record"
          ? `已移除「${target.name}」的管理记录。\n数据保留在：${target.home}\n本机节点可重新导入；远程容器继续运行。`
          : `已永久删除「${target.name}」的专属节点数据并移除记录。\n已清理：${target.home}\n软件钱包、其他节点、面板运行日志与独立备份保留。`;
      result.showModal();
    } catch (error) {
      $("delete-error").textContent = error.message;
      $("delete-error").hidden = false;
    } finally {
      value.password = "";
      busy = false;
      $("delete-progress").hidden = true;
      render();
    }
  };
})();
