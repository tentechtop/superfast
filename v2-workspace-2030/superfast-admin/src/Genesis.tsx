import { useEffect, useState } from "react";
import { desktop } from "./desktop";
import type { GenesisNetwork, LocalWallet } from "./desktop";
import { Badge, Card, Details } from "./components";

export function Genesis({
  refresh,
  notice,
  legacyOnly = false,
}: {
  refresh: () => void;
  notice: (message: string) => void;
  legacyOnly?: boolean;
}) {
  const [networks, setNetworks] = useState<GenesisNetwork[]>([]);
  const [wallets, setWallets] = useState<LocalWallet[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("我的 superfast 网络");
  const [walletID, setWalletID] = useState("");
  const [directory, setDirectory] = useState("");
  const [busy, setBusy] = useState("");
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState("");
  const load = async () => {
    const bridge = desktop();
    if (!bridge?.genesisNetworks) return;
    const [items, accounts, info] = await Promise.all([
      bridge.genesisNetworks(),
      bridge.wallets(),
      bridge.info(),
    ]);
    setNetworks(items);
    setWallets(accounts);
    setDirectory(info.ledgerDirectory || "");
    setWalletID((id) => id || accounts[0]?.id || "");
    setSelected((id) =>
      items.some((n) => n.id === id) ? id : items.at(-1)?.id || "",
    );
  };
  useEffect(() => {
    let active = true;
    if (!desktop()?.genesisNetworks) return;
    const poll = async () => {
      try {
        const items = await desktop()!.genesisNetworks();
        if (active) setNetworks(items);
      } catch {
        /* explicit operations report errors */
      }
    };
    void load().catch((e: Error) => {
      if (active) notice(e.message);
    });
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const run = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try {
      await action();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      await load().catch(() => {});
      refresh();
      setBusy("");
    }
  };
  const network = networks.find((n) => n.id === selected);
  if (legacyOnly && !networks.length) return null;
  return (
    <Card
      title={legacyOnly ? "已有网络连接资料" : "创建新网络"}
      action={
        !legacyOnly && (
          <button
            className="primary"
            disabled={!desktop()?.prepareGenesis || Boolean(busy)}
            onClick={() => {
              setOpen(true);
              void load().catch((e: Error) => notice(e.message));
            }}
          >
            创建新网络
          </button>
        )
      }
    >
      <div className="genesis-body">
        <p>从本机四节点模板完成创世，自动生成配置与独立身份，无需编写 JSON。</p>
        {!open && !networks.length && (
          <p className="muted">加入已有网络请使用下方「导入配置」。</p>
        )}
        {open && (
          <>
            <div className="info-note">
              本机开发网络：4 个 HotStuff-2 验证节点、EVM /
              Solidity、回环连接。节点均由这台电脑运行；跨电脑部署需要另行配置可达地址。
            </div>
            <Details
              value={Object.fromEntries([
                ["模板", "本机四节点 · 新链与独立账本"],
                ["初始供应", "100 亿 SFAST（八用途预算）"],
                ["发行与解绑", "滚动 365 天新增不超过 4.9% · 至少七天解绑"],
                ["创世公钥", "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"],
                [
                  "验证者引导",
                  "每节点 0.1 SFAST 质押 · 5% 佣金，从网络用途预算扣记",
                ],
              ])}
            />
            <form
              className="genesis-form"
              onSubmit={(event) => {
                event.preventDefault();
                void run("准备配置", async () => {
                  const item = await desktop()!.prepareGenesis({
                    name,
                    walletID,
                  });
                  setSelected(item.id);
                  setOpen(false);
                  setConfirmed(false);
                  notice(
                    "创世草稿已生成。核对网络身份后，用钱包签名完成创建。",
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
                  disabled={Boolean(busy)}
                />
              </label>
              <label className="field">
                节点归属钱包
                <select
                  value={walletID}
                  onChange={(e) => setWalletID(e.target.value)}
                  required
                  disabled={Boolean(busy)}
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
                <p>请先到左侧「钱包」离线创建或恢复钱包，再返回这里。</p>
              )}
              <div className="genesis-location">
                <span>账本位置：{directory || "尚未选择"}</span>
                <button
                  type="button"
                  className="outline"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void run("选择目录", async () => {
                      const value = await desktop()!.chooseLedgerDirectory();
                      if (value.directory) setDirectory(value.directory);
                    })
                  }
                >
                  选择账本位置
                </button>
              </div>
              <div className="genesis-actions">
                <button
                  className="primary"
                  disabled={Boolean(busy) || !walletID || !directory}
                >
                  {busy || "生成并预览创世配置"}
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={Boolean(busy)}
                  onClick={() => setOpen(false)}
                >
                  收起
                </button>
              </div>
            </form>
          </>
        )}
        {networks.length > 0 && (
          <>
            <label className="field">
              已创建的网络
              <select
                value={selected}
                disabled={Boolean(busy)}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setPassword("");
                  setConfirmed(false);
                }}
              >
                {networks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ·{" "}
                    {n.state === "draft" ? "待签名" : `${n.running}/4 节点运行`}
                  </option>
                ))}
              </select>
            </label>
            {network && (
              <>
                <div className="genesis-state">
                  <strong>{network.name}</strong>
                  <Badge tone={network.running === 4 ? "good" : "neutral"}>
                    {network.state === "draft"
                      ? "待签名确认"
                      : `${network.running}/4 节点运行`}
                  </Badge>
                </div>
                <Details
                  value={Object.fromEntries([
                    ["链 ID", network.chainID],
                    ["网络身份", network.chainIdentity],
                    ["创世哈希", network.genesisHash],
                    [
                      "创世时间",
                      new Date(network.genesisStartMillis).toLocaleString(),
                    ],
                    ["创世公钥", network.treasuryPublicKey],
                    ["节点归属公钥", network.ownerPublicKey],
                    ["账本与身份目录", network.directory],
                  ])}
                />
                {network.state === "draft" ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const secret = password;
                      setPassword("");
                      void run("签名并校验", async () => {
                        await desktop()!.completeGenesis({
                          id: network.id,
                          password: secret,
                        });
                        setConfirmed(false);
                        notice(
                          "网络已创建，四个节点配置已校验。点击「启动创世网络」开始运行。",
                        );
                      });
                    }}
                  >
                    {!legacyOnly && (
                      <p>
                        钱包仅签署这四个节点及本网络的归属声明。创世资金和治理仍由固定创世账户及链上规则控制。
                      </p>
                    )}
                    <label className="genesis-confirm">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                        disabled={Boolean(busy)}
                      />
                      我已核对这是新建的本机网络，并确认以上节点归属与账本位置
                    </label>
                    <label className="field">
                      归属钱包密码
                      <input
                        type="password"
                        autoComplete="off"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        disabled={Boolean(busy)}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={Boolean(busy) || !confirmed || !password}
                    >
                      {busy || "签名并完成创建"}
                    </button>
                  </form>
                ) : (
                  <div className="genesis-actions">
                    {!legacyOnly && (
                      <>
                        <button
                          className="primary"
                          disabled={Boolean(busy) || network.running === 4}
                          onClick={() =>
                            void run("启动并等待创世确认", async () => {
                              await desktop()!.controlGenesis(
                                network.id,
                                "start",
                              );
                              notice(
                                "四个创世节点已运行，并完成首次最终确认。",
                              );
                            })
                          }
                        >
                          {busy || "启动创世网络"}
                        </button>
                        <button
                          className="outline"
                          disabled={Boolean(busy) || !network.running}
                          onClick={() =>
                            void run("安全停止", async () => {
                              await desktop()!.controlGenesis(
                                network.id,
                                "stop",
                              );
                              notice("创世网络已安全停止，账本和身份已保留。");
                            })
                          }
                        >
                          安全停止全部节点
                        </button>
                      </>
                    )}
                    <button
                      className="outline"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void run("导出公开清单", async () => {
                          const result = await desktop()!.exportGenesis(
                            network.id,
                          );
                          if (result.saved)
                            notice(
                              "公开清单已导出，可在本机面板导入以加入网络；不含节点密钥。",
                            );
                        })
                      }
                    >
                      导出公开网络清单
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
