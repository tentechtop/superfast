import { useEffect, useRef, useState } from "react";
import { desktop } from "./desktop";
import type { LocalWallet, RewardQuote } from "./desktop";
import type { Data, NodeEntry } from "./api";
import { list, sfast, text } from "./api";
import { Card } from "./components";

export function rewardLamports(value: string) {
  if (!/^(0|[1-9]\d*)(\.\d{1,9})?$/.test(value))
    throw new Error("金额须为正数，最多 9 位小数");
  const [whole, fraction = ""] = value.split(".");
  const amount =
    BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9, "0"));
  if (amount <= 0n || amount > 18446744073709551615n)
    throw new Error("领取金额超出范围");
  return String(amount);
}
const displayAmount = (value: string) => {
  const amount = BigInt(value);
  return `${amount / 1_000_000_000n}.${String(amount % 1_000_000_000n).padStart(9, "0")}`;
};

export function RewardClaim({ node, data }: { node: NodeEntry; data: Data }) {
  const [wallets, setWallets] = useState<LocalWallet[]>([]),
    [walletID, setWalletID] = useState(""),
    [validator, setValidator] = useState(""),
    [quote, setQuote] = useState<RewardQuote>(),
    [amount, setAmount] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    void desktop()
      ?.wallets()
      .then((values) => {
        if (active) {
          setWallets(values);
          setWalletID(values[0]?.id || "");
        }
      })
      .catch((error: Error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [node.id]);
  const wallet = wallets.find((w) => w.id === walletID);
  const owned = list(data.validators).filter(
    (v) => v.staker_address === wallet?.publicKey,
  );
  const selected =
    owned.find((v) => v.account_address === validator) || owned[0];
  useEffect(() => {
    setQuote(undefined);
    setPassword("");
    setResult("");
    setError("");
  }, [walletID, validator, node.id]);
  const run = async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
      setPassword("");
    }
  };
  return (
    <Card title="领取验证者奖励">
      <p className="muted">
        自质押与委托收益按既定规则结算。本入口领取验证者账户扣除全部质押本金与租金后的可用余额，可能包含未绑定的创世余款；手续费由归属钱包支付，以链上实际扣款为准。
      </p>
      {!desktop() ? (
        <p>请在桌面客户端中使用归属钱包领取。</p>
      ) : (
        <>
          <div className="form-grid">
            <label>
              归属钱包
              <select
                aria-label="奖励归属钱包"
                value={walletID}
                disabled={busy}
                onChange={(e) => setWalletID(e.target.value)}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} · {w.address}
                  </option>
                ))}
              </select>
            </label>
            <label>
              验证者
              <select
                aria-label="领取奖励的验证者"
                value={text(selected?.account_address, "")}
                disabled={busy}
                onChange={(e) => setValidator(e.target.value)}
              >
                {owned.map((v) => (
                  <option
                    key={text(v.account_address)}
                    value={text(v.account_address)}
                  >
                    {text(v.account_address)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!owned.length && <p>当前钱包没有对应的验证者，请选择其归属钱包。</p>}
          <button
            disabled={busy || !selected}
            onClick={() =>
              void run(async () => {
                const next = await desktop()!.rewardQuote({
                  nodeID: node.id,
                  walletID,
                  validatorAddress: text(selected?.account_address),
                });
                setQuote(next);
                setAmount(displayAmount(next.availableLamports));
                setResult("");
              })
            }
          >
            {busy ? "处理中…" : "查询可领取奖励"}
          </button>
          {quote && (
            <div className="stack">
              <p>
                网络：{quote.chainID} · 可领取 {sfast(quote.availableLamports)}{" "}
                SFAST
              </p>
              <p className="mono">收款钱包：{quote.stakerAddress}</p>
              <div className="form-grid">
                <label>
                  领取金额 / SFAST
                  <input
                    aria-label="领取奖励金额"
                    value={amount}
                    disabled={busy}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label>
                  钱包密码
                  <input
                    aria-label="奖励领取钱包密码"
                    type="password"
                    autoComplete="off"
                    maxLength={512}
                    value={password}
                    disabled={busy}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              </div>
              <button
                className="primary"
                disabled={busy || !password}
                onClick={() =>
                  void run(async () => {
                    const currentPassword = password;
                    setPassword("");
                    const sent = await desktop()!.claimRewards({
                      quoteID: quote.quoteID,
                      password: currentPassword,
                      amountLamports: rewardLamports(amount),
                    });
                    setResult(
                      `${sent.finalized ? "奖励领取已最终确认" : "交易已提交，等待最终确认"}：${sent.signature}`,
                    );
                    setQuote(undefined);
                  })
                }
              >
                签署并领取奖励
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <p role="status" className="mono">
          {result}
        </p>
      )}
    </Card>
  );
}
