import { useEffect, useRef, useState } from "react";
import { desktop } from "./desktop";
import type { BootstrapNetwork, LocalWallet } from "./desktop";
import { Card, Badge, Details } from "./components";
import { Icon } from "./Icons";

export function ColdStart({
  refresh,
  notice,
  onManage,
  onImport,
  importing = false,
}: {
  refresh: () => void;
  notice: (s: string) => void;
  onManage?: () => void;
  onImport?: () => void;
  importing?: boolean;
}) {
  const [networks, setNetworks] = useState<BootstrapNetwork[]>([]),
    [wallets, setWallets] = useState<LocalWallet[]>([]);
  const [name, setName] = useState("我的 superfast 网络"),
    [walletID, setWalletID] = useState(""),
    [directory, setDirectory] = useState("");
  const [mode, setMode] = useState<"create" | "join" | "">(""),
    [busy, setBusy] = useState(""),
    [connection, setConnection] = useState("");
  const [selected, setSelected] = useState(""),
    [signing, setSigning] = useState(""),
    [password, setPassword] = useState(""),
    [shown, setShown] = useState("");
  const locked = useRef(false);
  const load = async () => {
    const b = desktop();
    if (!b?.bootstrapNetworks) return;
    const [items, ws, info] = await Promise.all([
      b.bootstrapNetworks(),
      b.wallets(),
      b.info(),
    ]);
    setNetworks(items);
    setWallets(ws);
    setWalletID((id) => id || ws[0]?.id || "");
    setDirectory(info.ledgerDirectory || "");
    setSelected((id) =>
      items.some((r) => r.id === id) ? id : items.at(-1)?.id || "",
    );
  };
  useEffect(() => {
    let active = true;
    void load().catch((e: Error) => {
      if (active) notice(e.message);
    });
    const timer = setInterval(() => {
      void desktop()
        ?.bootstrapNetworks?.()
        .then((items) => {
          if (active) setNetworks(items);
        })
        .catch(() => {});
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const run = async (label: string, fn: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      await load().catch(() => {});
      refresh();
      locked.current = false;
      setBusy("");
    }
  };
  const network = networks.find((r) => r.id === selected),
    signingNode = network?.nodes.find((n) => n.id === signing);
  const choose = () =>
    void run("选择账本位置", async () => {
      const result = await desktop()!.chooseLedgerDirectory();
      if (result.directory) setDirectory(result.directory);
    });
  const nextNode = () =>
    void run("准备连接信息", async () => {
      if (!network) return;
      setConnection(
        await desktop()!.bootstrapConnection(network.id, network.nodes[0].id),
      );
      setMode("join");
      setSigning("");
      setPassword("");
      setShown("");
    });
  return (
    <Card title="创建与加入网络">
      <div className="genesis-body">
        <div className="setup-choices">
          <button
            className={mode === "create" ? "primary" : "outline"}
            disabled={!desktop()?.createBootstrap || !!busy}
            onClick={() => {
              setMode("create");
              setShown("");
              setSigning("");
              setPassword("");
            }}
          >
            <Icon name="network" size={18} />
            创建新网络
          </button>
          <button
            className={mode === "join" ? "primary" : "outline"}
            disabled={!desktop() || !!busy}
            onClick={() => {
              setMode("join");
              setShown("");
              setSigning("");
              setPassword("");
            }}
          >
            <Icon name="nodes" size={18} />
            加入已有网络
          </button>
        </div>
        {mode === "create" && (
          <form
            className="setup-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run("创建首个节点", async () => {
                const result = await desktop()!.createBootstrap({
                  name,
                  walletID,
                });
                setSelected(result.id);
                setMode("");
                notice(
                  "已创建第一个节点。可继续添加节点，或到「节点管理」开始运行。",
                );
              });
            }}
          >
            <label className="field">
              网络名称
              <input
                required
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!!busy}
              />
            </label>
            <label className="field">
              质押管理钱包
              <select
                required
                value={walletID}
                onChange={(e) => setWalletID(e.target.value)}
                disabled={!!busy}
              >
                <option value="">请选择钱包</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} · {w.address}
                  </option>
                ))}
              </select>
            </label>
            {!wallets.length && (
              <p className="muted">
                请先到「钱包」创建或恢复钱包，再返回这里。
              </p>
            )}
            <div className="genesis-location">
              <span>首个节点账本位置：{directory || "尚未选择"}</span>
              <button
                type="button"
                className="outline"
                disabled={!!busy}
                onClick={choose}
              >
                选择账本位置
              </button>
            </div>
            <div className="genesis-actions">
              <button
                className="primary"
                disabled={!!busy || !walletID || !directory}
              >
                {busy || "只创建第一个节点"}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setMode("")}
              >
                取消
              </button>
            </div>
          </form>
        )}
        {mode === "join" && (
          <form
            className="setup-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run("创建并加入节点", async () => {
                const result = await desktop()!.joinBootstrap({ connection });
                setSelected(result.id);
                setMode("");
                setConnection("");
                notice(
                  `第 ${result.nodes.length} 个节点已加入。日常启停请到「节点管理」。`,
                );
              });
            }}
          >
            <label className="field">
              网络连接信息
              <textarea
                required
                rows={4}
                value={connection}
                onChange={(e) => setConnection(e.target.value)}
                disabled={!!busy}
                placeholder="粘贴已有节点的公开连接信息"
              />
            </label>
            <div className="genesis-location">
              <span>此新节点账本位置：{directory || "尚未选择"}</span>
              <button
                type="button"
                className="outline"
                disabled={!!busy}
                onClick={choose}
              >
                为此节点选择目录
              </button>
            </div>
            <p className="muted">
              新节点可使用另一块磁盘，已有节点保持原位置。当前连接信息用于本机引导网络。
            </p>
            <div className="genesis-actions">
              <button
                className="primary"
                disabled={!!busy || !connection || !directory}
              >
                {busy || "创建一个节点并加入"}
              </button>
              {onImport && (
                <button
                  type="button"
                  disabled={!desktop() || !!busy || importing}
                  onClick={onImport}
                >
                  {importing ? "正在导入…" : "从文件导入网络清单"}
                </button>
              )}
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setMode("")}
              >
                取消
              </button>
            </div>
          </form>
        )}
        {networks.length > 1 && (
          <label className="field">
            选择网络
            <select
              value={selected}
              disabled={!!busy}
              onChange={(e) => {
                setSelected(e.target.value);
                setMode("");
                setConnection("");
                setSigning("");
                setPassword("");
                setShown("");
              }}
            >
              {networks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {network && (
          <section className="bootstrap-progress">
            <div className="genesis-state">
              <h3>{network.name}</h3>
              <Badge tone={network.state === "ready" ? "good" : "neutral"}>
                {network.state === "ready"
                  ? "创世已完成"
                  : network.state === "activating"
                    ? "创世切换待恢复"
                    : `${network.registered}/4 已登记`}
              </Badge>
            </div>
            <ol className="setup-progress" aria-label="网络创建进度">
              <li className="complete">1 · 网络已创建</li>
              <li className={network.nodes.length === 4 ? "complete" : ""}>
                2 · 节点 {network.nodes.length}/4
              </li>
              <li className={network.registered === 4 ? "complete" : ""}>
                3 · 登记 {network.registered}/4
              </li>
              <li className={network.state === "ready" ? "complete" : ""}>
                4 · 创世运行
              </li>
            </ol>
            {network.state === "awaiting" && (
              <>
                <p className="muted">
                  四份有效登记完成后会自动创世运行。每个节点分别签名，由同一个钱包管理初始质押。
                </p>
                <div className="genesis-actions">
                  <button
                    className="primary"
                    disabled={!!busy || network.nodes.length >= 4}
                    onClick={nextNode}
                  >
                    添加下一个节点
                  </button>
                  <button
                    disabled={!!busy}
                    onClick={() =>
                      void run("读取连接信息", async () =>
                        setShown(
                          await desktop()!.bootstrapConnection(
                            network.id,
                            network.nodes[0].id,
                          ),
                        ),
                      )
                    }
                  >
                    连接信息
                  </button>
                </div>
                <ul className="registration-list" aria-label="初始验证者登记">
                  {network.nodes.map((n) => (
                    <li key={n.id}>
                      <strong>{n.name}</strong>
                      <Badge tone={n.registered ? "good" : "neutral"}>
                        {n.registered ? "已登记" : "待登记"}
                      </Badge>
                      {!n.registered && (
                        <button
                          className="outline"
                          disabled={!!busy}
                          aria-label={`登记 ${n.name}`}
                          onClick={() => {
                            setSigning(n.id);
                            setMode("");
                            setShown("");
                            setPassword("");
                          }}
                        >
                          登记验证者
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {signingNode &&
              !signingNode.registered &&
              network.state === "awaiting" && (
                <form
                  className="setup-form signing-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const secret = password;
                    setPassword("");
                    void run("签署并验证登记", async () => {
                      const result = await desktop()!.registerBootstrap({
                        id: network.id,
                        nodeID: signingNode.id,
                        password: secret,
                      });
                      setSigning("");
                      notice(
                        result.state === "ready"
                          ? "四份登记已验签，网络已自动创世并完成首次最终确认。"
                          : `登记已完成：${result.registered}/4。`,
                      );
                    });
                  }}
                >
                  <strong>登记 {signingNode.name}</strong>
                  <p className="muted">
                    初始质押 0.1 SFAST，佣金
                    5%，由创世网络预算分配。核对节点与钱包后签名，不扣除此钱包原有余额。
                  </p>
                  <Details
                    value={{
                      质押管理公钥: network.stakerPublicKey,
                      节点身份: signingNode.peerID,
                      验证者账户: signingNode.validatorPublicKey,
                    }}
                  />
                  <label className="field">
                    钱包密码
                    <input
                      type="password"
                      required
                      autoComplete="off"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={!!busy}
                    />
                  </label>
                  <div className="genesis-actions">
                    <button className="primary" disabled={!!busy || !password}>
                      {busy || "确认登记"}
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        setSigning("");
                        setPassword("");
                      }}
                    >
                      取消
                    </button>
                  </div>
                </form>
              )}
            {shown && (
              <div className="setup-form">
                <label className="field">
                  公开连接信息
                  <textarea readOnly rows={4} value={shown} />
                </label>
                <div className="genesis-actions">
                  <button
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(shown)
                        .then(() => notice("连接信息已复制。"))
                        .catch(() => notice("请选中连接信息复制。"))
                    }
                  >
                    复制连接信息
                  </button>
                  <button onClick={() => setShown("")}>收起</button>
                </div>
              </div>
            )}
            {(network.state === "activating" ||
              (network.state === "awaiting" && network.registered === 4)) && (
              <button
                className="primary"
                disabled={!!busy}
                onClick={() =>
                  void run("恢复创世", async () => {
                    await desktop()!.resumeBootstrap(network.id);
                    notice("创世已恢复，节点已完成最终确认。");
                  })
                }
              >
                {busy || "继续完成创世"}
              </button>
            )}
            {network.state === "ready" && (
              <div className="genesis-actions">
                {onManage && (
                  <button className="primary" onClick={onManage}>
                    管理节点
                  </button>
                )}
                <button
                  disabled={!!busy}
                  onClick={() =>
                    void run("导出网络清单", async () => {
                      const result = await desktop()!.exportBootstrap(
                        network.id,
                      );
                      if (result.saved) notice("公开网络清单已导出。");
                    })
                  }
                >
                  导出公开网络清单
                </button>
              </div>
            )}
            <details className="node-technical">
              <summary>网络信息与创世规则</summary>
              <Details
                value={{
                  "链 ID": network.chainID,
                  网络身份: network.chainIdentity || "等待冻结",
                  网络清单位置: network.directory,
                  质押管理公钥: network.stakerPublicKey,
                  启动条件: "4 个验证者、每节点 0.1 SFAST 初始质押",
                  运行范围: "当前为本机回环网络",
                  经济政策:
                    "固定创世公钥、100 亿 SFAST 初始供应、八用途预算、滚动发行与解绑规则",
                }}
              />
            </details>
          </section>
        )}
      </div>
    </Card>
  );
}
