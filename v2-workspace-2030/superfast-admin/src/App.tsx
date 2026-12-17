import { useEffect, useState } from "react";
import { api, authorize, record, readSession } from "./api";
import type { NodeEntry } from "./api";
import { Badge, Card, Details } from "./components";

import { desktop } from "./desktop";
import type { DesktopInfo, DesktopSettings } from "./desktop";
import { Icon } from "./Icons";

import { NodeWorkspace } from "./NodeWorkspace";

const navigation = [
  ["节点管理", "nodes"],
  ["创建与加入", "network"],
  ["网络连接", "network"],
  ["验证者", "validators"],
  ["链上查询", "explorer"],
  ["运行日志", "logs"],
  ["钱包", "wallet"],
  ["设置", "settings"],
];
const memory = (value: unknown) =>
  typeof value === "number" && value > 0
    ? `${(value / 1048576).toFixed(1)} MB`
    : "—";

function Settings({
  node,
  notice,
}: {
  node?: NodeEntry;
  notice: (value: string) => void;
}) {
  const [info, setInfo] = useState<DesktopInfo>();
  const [settings, setSettings] = useState<DesktopSettings>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void desktop()?.info().then(setInfo);
    void desktop()?.settings().then(setSettings);
  }, []);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const update = (key: keyof DesktopSettings) =>
    void run(async () => {
      const next = await desktop()!.updateSettings({
        ...settings!,
        [key]: !settings![key],
      });
      setSettings(next);
    });
  return (
    <div className="settings-stack">
      <Card title="桌面偏好">
        <div className="setting-row">
          <div>
            <strong>关闭窗口后留在托盘</strong>
            <p>节点继续运行，可从系统托盘重新打开面板。</p>
          </div>
          <button
            className={`switch ${settings?.closeToTray ? "on" : ""}`}
            role="switch"
            aria-checked={settings?.closeToTray || false}
            aria-label="关闭窗口后留在托盘"
            disabled={!settings || busy}
            onClick={() => update("closeToTray")}
          >
            <span />
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>登录系统时启动面板</strong>
            <p>仅打开控制面板，节点仍需手动启动。</p>
          </div>
          <button
            className={`switch ${settings?.launchAtLogin ? "on" : ""}`}
            role="switch"
            aria-checked={settings?.launchAtLogin || false}
            aria-label="开机启动面板"
            disabled={!settings || busy}
            onClick={() => update("launchAtLogin")}
          >
            <span />
          </button>
        </div>
      </Card>
      <Card title="数据与诊断">
        <Details
          value={{
            应用版本: info?.version,
            程序位置: info?.installationDirectory,
            应用配置目录: info?.dataDirectory,
            加密钱包目录: info?.walletDirectory,
            新节点账本保存位置:
              info?.ledgerDirectory || "未选择，首次运行时选择",
            当前节点账本目录: node?.dataDirectory || "尚未创建",
            主机物理内存: memory(info?.hostMemoryBytes),
          }}
        />
        <p className="muted">
          管理端配置、加密钱包和缓存保存在程序位置下的 data
          文件夹。节点账本仍可分别选址。 旧版 AppData
          数据不会自动载入；已有钱包可通过助记词或加密备份恢复。
        </p>
        <div className="button-row">
          <button
            disabled={!desktop() || busy}
            onClick={() =>
              void run(async () => {
                const result = await desktop()!.chooseLedgerDirectory();
                if (!result.canceled) {
                  setInfo(await desktop()!.info());
                  notice(
                    "账本位置已保存，将用于新建节点。已有账本保留原位置。",
                  );
                }
              })
            }
          >
            <Icon name="folder" size={17} />
            选择账本位置
          </button>
          <button
            disabled={
              !desktop() ||
              busy ||
              (!node?.dataDirectory && !info?.ledgerDirectory)
            }
            onClick={() =>
              void run(async () => {
                const error = await desktop()!.openLedger(node?.id);
                if (error) throw new Error(error);
              })
            }
          >
            打开账本目录
          </button>
          <button
            disabled={!desktop() || busy}
            onClick={() =>
              void run(async () => {
                const error = await desktop()!.openData();
                if (error) throw new Error(error);
              })
            }
          >
            <Icon name="folder" size={17} />
            打开应用配置目录
          </button>
          <button
            disabled={!desktop() || !node || busy}
            onClick={() =>
              void run(async () =>
                notice((await desktop()!.checkConfig(node!.id)).message),
              )
            }
          >
            检查当前配置
          </button>
          <button
            disabled={!desktop() || busy}
            onClick={() =>
              void run(async () => {
                const result = await desktop()!.diagnostics();
                if (result.saved)
                  notice("诊断摘要已导出，未包含密钥和配置内容。");
              })
            }
          >
            导出诊断摘要
          </button>
        </div>
      </Card>
      <Card title="关于 superfast Node">
        <div className="about">
          <img src="/brand.png" alt="superfast" />
          <div>
            <h3>
              superfast Node{" "}
              <Badge>
                {info?.platform === "linux" ? "Linux" : "Windows"} 预览版
              </Badge>
            </h3>
            <p>superfast 链 · HotStuff-2 · EVM / Solidity</p>
            <p className="muted">
              配置、身份与账本按网络独立保存。程序升级不会自动迁移历史链。
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(() => readSession()),
    [credential, setCredential] = useState("");
  const [nodes, setNodes] = useState<NodeEntry[]>([]),
    [selected, setSelected] = useState(""),
    [page, setPage] = useState("节点管理"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [importing, setImporting] = useState(false),
    [firstRunBusy, setFirstRunBusy] = useState(false),
    [defaultNetwork, setDefaultNetwork] =
      useState<DesktopInfo["defaultNetwork"]>();
  useEffect(() => {
    let active = true;
    void desktop()
      ?.info?.()
      .then((info) => {
        if (active) setDefaultNetwork(info.defaultNetwork);
      })
      .catch((error: Error) => {
        if (active) {
          setDefaultNetwork({ available: false });
          setNotice(error.message);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!authenticated) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const result = record(
          await api("/api/nodes", { signal: abort.signal }),
        );
        if (abort.signal.aborted) return;
        const current = result.nodes as NodeEntry[];
        setNodes(current);
        setSelected((old) =>
          current.some((node) => node.id === old) ? old : current[0]?.id || "",
        );
        setError("");
      } catch (error) {
        if (!abort.signal.aborted) setError((error as Error).message);
      }
      if (!abort.signal.aborted) timer = setTimeout(() => void load(), 3000);
    };
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [authenticated, revision]);
  const onImport = async () => {
    setImporting(true);
    setNotice("");
    try {
      const result = await desktop()!.importConfig();
      if (!result.canceled) {
        setRevision((r) => r + 1);
        setSelected(result.id || "");
        setPage("节点管理");
        setNotice("节点已添加，点击卡片上的「开始」即可运行。");
      }
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setImporting(false);
    }
  };
  const onFirstRun = async () => {
    if (!desktop() || !defaultNetwork?.available || firstRunBusy || importing)
      return;
    setFirstRunBusy(true);
    setNotice("");
    try {
      const result = await desktop()!.runNode();
      if (result.id) setSelected(result.id);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setRevision((value) => value + 1);
      setFirstRunBusy(false);
    }
  };
  if (!authenticated)
    return (
      <div className="login">
        <img src="/brand.png" alt="superfast" />
        <h1>superfast Node</h1>
        <p>连接本机管理服务</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            authorize(credential);
            setCredential("");
            setAuthenticated(true);
          }}
        >
          <label className="field">
            会话令牌
            <input
              type="password"
              value={credential}
              autoComplete="off"
              onChange={(event) => setCredential(event.target.value)}
              required
            />
          </label>
          <button className="primary">进入控制面板</button>
        </form>
      </div>
    );
  const node = nodes.find((entry) => entry.id === selected);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/brand.png" alt="superfast" />
          <span>
            superfast<small>Node</small>
          </span>
        </div>
        <nav aria-label="主导航">
          {navigation.map(([title, icon]) => (
            <button
              key={title}
              className={`nav-item ${page === title || (title === "节点管理" && page === "节点详情") ? "selected" : ""}`}
              aria-current={
                page === title || (title === "节点管理" && page === "节点详情")
                  ? "page"
                  : undefined
              }
              onClick={() => setPage(title)}
            >
              <Icon name={icon} />
              <span>{title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-dot" />
            本机控制面板
          </div>
          <dl>
            <div>
              <dt>已配置节点</dt>
              <dd>{nodes.length}</dd>
            </div>
            <div>
              <dt>管理中</dt>
              <dd>{nodes.filter((node) => node.process.owned).length}</dd>
            </div>
          </dl>
          <span className="version-label">桌面 · 预览版</span>
        </div>
      </aside>
      <main>
        <header className="appbar">
          <h1>{page}</h1>
          <div className="appbar-actions">
            <button
              className="icon-button"
              aria-label="刷新节点数据"
              onClick={() => setRevision((r) => r + 1)}
            >
              <Icon name="refresh" size={21} />
            </button>
            <button
              className="icon-button"
              aria-label="使用帮助"
              onClick={() =>
                setNotice(
                  "在「节点管理」的卡片上直接点击「开始」或「停止」，点击「详情」查看运行数据。「创建与加入」负责新网络、添加节点与初始验证者登记。关闭窗口后可从托盘重新打开面板。",
                )
              }
            >
              <Icon name="help" size={22} />
            </button>
            <button
              className="icon-button"
              aria-label="打开设置"
              onClick={() => setPage("设置")}
            >
              <Icon name="settings" size={22} />
            </button>
          </div>
        </header>
        <div className="page-content">
          {error && (
            <div className="banner error" role="alert">
              {error}
              <button onClick={() => setRevision((r) => r + 1)}>重试</button>
              <button onClick={() => setAuthenticated(false)}>重新登录</button>
            </div>
          )}
          {notice && (
            <div className="banner notice" role="status">
              <span>{notice}</span>
              <button aria-label="关闭提示" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          <NodeWorkspace
            nodes={nodes}
            node={node}
            page={page}
            select={setSelected}
            navigate={setPage}
            settings={<Settings node={node} notice={setNotice} />}
            onImport={() => void onImport()}
            importing={importing}
            onFirstRun={() => void onFirstRun()}
            firstRunBusy={firstRunBusy}
            defaultNetwork={defaultNetwork}
            refresh={() => setRevision((r) => r + 1)}
            refreshVersion={revision}
            notice={setNotice}
          />
        </div>
      </main>
    </div>
  );
}
