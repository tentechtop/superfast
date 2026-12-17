import { useEffect, useRef, useState } from "react";
import { api, rpc, record, text, sfast } from "./api";
import type { NodeEntry } from "./api";
import { desktop } from "./desktop";
import type {
  LocalWallet,
  WalletSnapshot,
  WalletHistory,
  TransferQuote,
  WalletJournal,
  ReceiveInput,
  TransferInput,
  HistoryInput,
} from "./desktop";
import { Card } from "./components";
import { parseSFAST } from "../shared/native-wallet.mjs";
import {
  connectSnap,
  signSnap,
  disconnectSnap,
  watchSnapSession,
  clearSnapSession,
} from "./snap-adapter";
import type { SnapChannel } from "./snap-adapter";
import { SNAP_TARGETS } from "../shared/snap-policy.mjs";

const externalCall = async <T,>(action: string, input: unknown): Promise<T> =>
  (await api("/api/wallet/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })) as T;
const states: Record<string, string> = {
  local_prepared: "本机待提交（尚未确认广播）",
  canceled: "已取消，未广播",
  broadcast: "已广播",
  pending: "待确认",
  finalized: "最终确认",
  chain_failed: "链上失败",
  rejected: "节点拒绝",
  unknown: "结果未知，继续查询；请勿重复付款",
};
const historyTime = (value: string) => {
  const time = Number(value);
  return Number.isSafeInteger(time) && time > 0 && time <= 8640000000000000
    ? new Date(time).toLocaleString()
    : "未知";
};
export function NativeAssets({ nodes }: { nodes: NodeEntry[] }) {
  const [wallets, setWallets] = useState<LocalWallet[]>([]),
    [walletID, setWalletID] = useState(""),
    [nodeID, setNodeID] = useState(nodes[0]?.id || ""),
    [external, setExternal] = useState<LocalWallet>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const [snapChannel, setSnapChannel] = useState<SnapChannel>("stable");
  const mounted = useRef(true),
    selection = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      selection.current++;
    };
  }, []);
  useEffect(() => {
    let live = true;
    void desktop()
      ?.wallets()
      .then((items) => {
        if (live) {
          setWallets(items);
          setWalletID((id) =>
            items.some((w) => w.id === id) ? id : items[0]?.id || "",
          );
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  useEffect(() => {
    const unsubscribe = watchSnapSession((reason) => {
      setExternal(undefined);
      if (reason) setError(reason);
    });
    return () => {
      unsubscribe();
      clearSnapSession();
    };
  }, []);
  const wallet = external || wallets.find((w) => w.id === walletID),
    node = nodes.find((n) => n.id === nodeID);
  return (
    <Card title="SFAST 资产钱包">
      <div className="form-grid">
        <label>
          钱包网络节点
          <select
            aria-label="钱包网络节点"
            value={nodeID}
            onChange={(e) => {
              selection.current++;
              clearSnapSession();
              setNodeID(e.target.value);
              setExternal(undefined);
              setError("");
            }}
          >
            <option value="">请选择网络节点</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name} · {n.chainID || n.rpc}
              </option>
            ))}
          </select>
        </label>
        {desktop() && (
          <label>
            资产账户
            <select
              aria-label="资产账户"
              value={walletID}
              onChange={(e) => {
                setWalletID(e.target.value);
                clearSnapSession();
                setExternal(undefined);
                setError("");
              }}
            >
              <option value="">请选择钱包</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.address}
                </option>
              ))}
            </select>
          </label>
        )}
        <button onClick={() => setRevision((r) => r + 1)}>刷新钱包列表</button>
        {!desktop() && (
          <label>
            MetaMask 接入方式
            <select
              aria-label="MetaMask 接入方式"
              value={snapChannel}
              disabled={busy}
              onChange={(e) => {
                selection.current++;
                clearSnapSession();
                setExternal(undefined);
                setSnapChannel(e.target.value as SnapChannel);
                setError("");
              }}
            >
              <option value="stable">普通 MetaMask（发布前候选）</option>
              <option value="flask">Flask 本地开发</option>
            </select>
          </label>
        )}
        {!desktop() && (
          <button
            disabled={!node || busy}
            onClick={async () => {
              if (!node || busy) return;
              setBusy(true);
              setError("");
              const epoch = selection.current;
              try {
                const status = record(await rpc(node.id, "getNodeStatus"));
                const result = await connectSnap(
                  {
                    chainID: text(status.chain_id),
                    chainIdentity: text(status.chain_identity_hash),
                  },
                  snapChannel,
                );
                if (mounted.current && epoch === selection.current)
                  setExternal({
                    id: "",
                    name: SNAP_TARGETS[snapChannel].label,
                    ...result,
                    createdAt: "",
                  });
              } catch (e) {
                if (mounted.current && epoch === selection.current)
                  setError((e as Error).message);
              } finally {
                if (mounted.current) setBusy(false);
              }
            }}
          >
            {snapChannel === "stable"
              ? "连接 MetaMask SFAST"
              : "连接 MetaMask 开发 Snap"}
          </button>
        )}
        {external && (
          <button
            onClick={() => {
              selection.current++;
              setExternal(undefined);
              void disconnectSnap().catch((e) => {
                if (mounted.current) setError(e.message);
              });
            }}
          >
            断开 Snap
          </button>
        )}
      </div>
      <p>
        选择已运行节点；余额与收款信息绑定链身份。可花余额保留租金，转账另付核心预估手续费。
      </p>
      {!desktop() && snapChannel === "stable" && (
        <p role="note">
          发布前候选尚未发布到 npm 或进入 MetaMask
          允许列表；普通稳定版暂不能完成安装。连接不会回退到本地开发
          Snap。账户仍为 superfast 原生 Ed25519，不是添加 Ethereum RPC。
        </p>
      )}
      {desktop() && (
        <p>
          外部钱包开发接入：在独立浏览器启动本机管理页后连接 MetaMask
          Snap。桌面内置钱包在本机主进程签名。
        </p>
      )}
      {error && (
        <p role="alert" className="banner error">
          {error}
        </p>
      )}
      {!node ? (
        <p>尚未选择网络，离线创建与备份钱包可继续使用。</p>
      ) : !wallet ? (
        <p>请选择本机钱包或在开发浏览器连接 Snap。</p>
      ) : (
        <AssetAccount
          key={node.id + "/" + wallet.publicKey}
          node={node}
          wallet={wallet}
          external={Boolean(external)}
        />
      )}
    </Card>
  );
}

function AssetAccount({
  node,
  wallet,
  external,
}: {
  node: NodeEntry;
  wallet: LocalWallet;
  external: boolean;
}) {
  const [snapshot, setSnapshot] = useState<WalletSnapshot>(),
    [history, setHistory] = useState<WalletHistory>(),
    [quote, setQuote] = useState<TransferQuote>(),
    [recipient, setRecipient] = useState(""),
    [amount, setAmount] = useState(""),
    [receiveAmount, setReceiveAmount] = useState(""),
    [receipt, setReceipt] = useState<{ uri: string; qrDataURL: string }>(),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [stale, setStale] = useState(false),
    [clock, setClock] = useState(Date.now());
  const live = useRef(true),
    lock = useRef(false),
    currentQuote = useRef<TransferQuote | undefined>(undefined),
    epoch = useRef(0);
  const input = { nodeID: node.id, publicKey: wallet.publicKey };
  const call = {
    snapshot: () =>
      external
        ? externalCall<WalletSnapshot>("snapshot", input)
        : desktop()!.walletSnapshot(input),
    receive: (i: ReceiveInput) =>
      external
        ? externalCall<{ uri: string; qrDataURL: string }>("receive", i)
        : desktop()!.walletReceive(i),
    quote: (i: TransferInput) =>
      external
        ? externalCall<TransferQuote>("quote", i)
        : desktop()!.walletQuote(i),
    history: (i: HistoryInput) =>
      external
        ? externalCall<WalletHistory>("history", i)
        : desktop()!.walletHistory(i),
    cancel: (id: string) =>
      external
        ? externalCall("cancel", { quoteID: id })
        : desktop()!.walletCancel(id),
  };
  const invalidate = () => {
    epoch.current++;
    setQuote(undefined);
    setPassword("");
    if (currentQuote.current)
      void call.cancel(currentQuote.current.quoteID).catch(() => {});
    currentQuote.current = undefined;
  };
  const load = async (cursor = "", append = false) => {
    const snap = await call.snapshot();
    if (!live.current) return;
    setSnapshot(snap);
    setStale(false);
    const page = await call.history({
      ...input,
      chainID: snap.chainID,
      chainIdentity: snap.chainIdentity,
      cursor,
    });
    if (live.current)
      setHistory((old) =>
        append && old
          ? {
              ...page,
              records: [
                ...old.records,
                ...page.records.filter(
                  (r) => !old.records.some((x) => x.signature === r.signature),
                ),
              ],
            }
          : page,
      );
    return snap;
  };
  const perform = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      if (live.current) setError((e as Error).message);
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    live.current = true;
    void load().catch((e) => {
      if (live.current) {
        setError(e.message);
        setStale(true);
      }
    });
    const timer = setInterval(() => {
      setClock(Date.now());
    }, 1000);
    let polling = false;
    const poll = setInterval(() => {
      if (polling || lock.current || currentQuote.current) return;
      polling = true;
      void load()
        .then(() => {
          if (live.current) setError("");
        })
        .catch((e) => {
          if (live.current) {
            setError(e.message);
            setStale(true);
          }
        })
        .finally(() => {
          polling = false;
        });
    }, 10000);
    return () => {
      live.current = false;
      epoch.current++;
      clearInterval(timer);
      clearInterval(poll);
      if (currentQuote.current)
        void call.cancel(currentQuote.current.quoteID).catch(() => {});
    };
  }, []);
  useEffect(() => {
    const hide = () => {
      setPassword("");
    };
    window.addEventListener("blur", hide);
    return () => window.removeEventListener("blur", hide);
  }, []);
  const receiveInput: ReceiveInput | undefined = snapshot
    ? {
        ...input,
        chainID: snapshot.chainID,
        chainIdentity: snapshot.chainIdentity,
        amountLamports: receiveAmount ? parseReceiveAmount(receiveAmount) : "",
      }
    : undefined;
  const outdated = stale || !snapshot || clock - snapshot.refreshedAt > 30000;
  return (
    <section className="native-assets">
      <p className="mono">{wallet.address}</p>
      <p className="mono">原始公钥：{wallet.publicKey}</p>
      <button
        disabled={busy}
        onClick={() =>
          void perform(async () => {
            invalidate();
            try {
              await load();
            } catch (e) {
              setStale(true);
              throw e;
            }
          })
        }
      >
        刷新余额与记录
      </button>
      {snapshot && (
        <>
          <p>网络：{snapshot.chainID}</p>
          <p className="mono">链身份：{snapshot.chainIdentity}</p>
          <dl className="wallet-balances">
            <dt>已确认余额</dt>
            <dd>{sfast(snapshot.balance_lamports)} SFAST</dd>
            <dt>可花余额（另付手续费）</dt>
            <dd>{sfast(snapshot.spendable_lamports)} SFAST</dd>
            <dt>租金保留</dt>
            <dd>{sfast(snapshot.rent_reserve_lamports)} SFAST</dd>
          </dl>
          <p>
            {snapshot.exists
              ? "账户已创建"
              : "账户尚未创建；首次收款须满足租金"}{" "}
            · 更新于 {new Date(snapshot.refreshedAt).toLocaleTimeString()}{" "}
            {outdated && "· 数据已过期，请刷新"}
          </p>
        </>
      )}
      {!snapshot && <p>余额尚不可用，不代表零余额。</p>}
      {error && (
        <p role="alert" className="banner error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <h3>收款</h3>
      <label>
        收款金额（可选，SFAST）
        <input
          aria-label="收款金额"
          value={receiveAmount}
          onChange={(e) => {
            setReceiveAmount(e.target.value);
            setReceipt(undefined);
          }}
        />
      </label>
      <button
        disabled={!snapshot || busy}
        onClick={() =>
          void perform(async () => {
            if (!receiveInput) return;
            if (receiveAmount) parseSFAST(receiveAmount);
            const result = await call.receive(receiveInput);
            if (live.current) setReceipt(result);
          })
        }
      >
        生成公开收款二维码
      </button>
      {receipt && (
        <div>
          <img
            width="256"
            height="256"
            src={receipt.qrDataURL}
            alt="SFAST 公开收款二维码"
          />
          <p className="mono wallet-uri">{receipt.uri}</p>
          <button
            onClick={() =>
              void perform(async () => {
                if (!external && receiveInput)
                  await desktop()!.copyWalletReceive(receiveInput);
                else await navigator.clipboard.writeText(receipt.uri);
                if (live.current) setNotice("公开收款信息已复制");
              })
            }
          >
            复制公开收款信息
          </button>
        </div>
      )}
      <h3>转账</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void perform(async () => {
            if (!snapshot) return;
            invalidate();
            const version = epoch.current;
            const value = await call.quote({
              ...input,
              walletID: external ? "" : wallet.id,
              chainID: snapshot.chainID,
              chainIdentity: snapshot.chainIdentity,
              recipient,
              amountLamports: parseSFAST(amount),
            });
            if (live.current && version === epoch.current) {
              currentQuote.current = value;
              setQuote(value);
            } else void call.cancel(value.quoteID).catch(() => {});
          });
        }}
      >
        <label>
          收款地址或公开收款信息
          <input
            aria-label="收款地址"
            value={recipient}
            disabled={busy}
            onChange={(e) => {
              invalidate();
              setRecipient(e.target.value);
            }}
            autoComplete="off"
          />
        </label>
        <label>
          转账金额（SFAST）
          <input
            aria-label="转账金额"
            value={amount}
            disabled={busy}
            onChange={(e) => {
              invalidate();
              setAmount(e.target.value);
            }}
            inputMode="decimal"
            autoComplete="off"
          />
        </label>
        <button
          disabled={
            busy || outdated || !recipient || !amount || !snapshot?.transferable
          }
        >
          预估手续费并核对
        </button>
      </form>
      {quote && (
        <div
          className="transfer-confirm"
          role="region"
          aria-label="确认原生转账"
        >
          <h4>核对转账</h4>
          <p>网络：{quote.intent.chainID}</p>
          <p className="mono">链身份：{quote.intent.chainIdentity}</p>
          <p className="mono">完整收款地址：T{quote.intent.to}</p>
          <p>金额：{sfast(quote.intent.amountLamports)} SFAST</p>
          <p>
            手续费：{sfast(quote.intent.feeLamports)} SFAST（
            {quote.intent.feeLamports} lamports）
          </p>
          <p>
            报价剩余{" "}
            {Math.max(0, Math.ceil((quote.intent.expiresAt - clock) / 1000))} 秒
          </p>
          {!external && (
            <label>
              解锁钱包密码
              <input
                aria-label="解锁钱包密码"
                type="password"
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
              />
            </label>
          )}
          <button
            disabled={
              busy ||
              quote.intent.expiresAt <= clock ||
              (!external && !password)
            }
            onClick={() =>
              void perform(async () => {
                const q = quote,
                  pass = password;
                setPassword("");
                let result: WalletJournal;
                if (external) {
                  const signed = await signSnap(q.intent);
                  if (
                    !live.current ||
                    currentQuote.current?.quoteID !== q.quoteID
                  ) {
                    void call.cancel(q.quoteID).catch(() => {});
                    return;
                  }
                  result = await externalCall<WalletJournal>("submit", {
                    quoteID: q.quoteID,
                    signatureHex: signed.signatureHex,
                  });
                } else
                  result = await desktop()!.walletSend({
                    quoteID: q.quoteID,
                    password: pass,
                  });
                if (live.current) {
                  invalidate();
                  setNotice(
                    `${states[result.state] || result.state} · ${result.signature}`,
                  );
                  await load();
                }
              })
            }
          >
            确认并{external ? "在 Snap 中签名" : "解锁签名"}
          </button>
          <button disabled={busy} onClick={invalidate}>
            取消转账
          </button>
        </div>
      )}
      <h3>交易记录</h3>
      <p>超时与未知结果不会自动重签或重发。刷新可恢复已保存的交易 ID。</p>
      {history?.local
        .filter(
          (e) => !history.records.some((r) => r.signature === e.signature),
        )
        .map((e) => (
          <article className="wallet-history" key={e.id}>
            <p>
              转出 · {sfast(e.intent.amountLamports)} SFAST ·{" "}
              {states[e.state] || e.state}
            </p>
            <p>手续费：{sfast(e.intent.feeLamports)} SFAST</p>
            <p className="mono">{e.signature}</p>
          </article>
        ))}
      {history?.records.map((r) => (
        <article className="wallet-history" key={r.signature}>
          <p>
            {r.direction} · {r.kind} · {sfast(r.amount_lamports)} SFAST ·{" "}
            {states[r.state] || r.state}
          </p>
          <p>
            手续费：{sfast(r.fee_lamports)} SFAST（付款人费用，单列） · 区块{" "}
            {r.block_height} / slot {r.slot}
          </p>
          <p>
            提交时间：
            {historyTime(r.submit_time_unix_milli)}
          </p>
          <p className="mono">对方：{r.counterparty || "—"}</p>
          <p className="mono">{r.signature}</p>
        </article>
      ))}
      {history && !history.local.length && !history.records.length && (
        <p>当前账户暂无交易记录。</p>
      )}
      {history?.hasMore && (
        <button
          disabled={busy}
          onClick={() =>
            void perform(async () => {
              await load(history.nextCursor, true);
            })
          }
        >
          加载更多交易
        </button>
      )}
    </section>
  );
}
function parseReceiveAmount(value: string) {
  try {
    return parseSFAST(value);
  } catch {
    return "invalid";
  }
}
