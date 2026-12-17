import { useEffect, useRef, useState } from "react";
import { Badge, Card, Details, Empty } from "./components";
import { desktop } from "./desktop";
import type {
  LocalWallet,
  MnemonicDraft,
  MnemonicBackup,
  RecoveryKind,
} from "./desktop";

const STANDARD: RecoveryKind = "bip39-slip10-ed25519";
const LEGACY: RecoveryKind = "superfast-raw-seed-words-v1";
const kindName = (kind?: RecoveryKind) =>
  kind === STANDARD ? "标准助记词钱包" : "旧版钱包 · 24 词种子备份";
function Words({ value }: { value: MnemonicBackup }) {
  return (
    <div className="mnemonic-display">
      <p>
        <strong>{kindName(value.recoveryKind)}</strong>
      </p>
      {value.recoveryKind === LEGACY && (
        <p className="banner warn">
          恢复这组单词时请选择「旧版钱包 24
          词备份」，以恢复相同地址。它采用原始种子编码，与标准 HD
          助记词的派生方式不同。
        </p>
      )}
      <p>请按顺序离线抄写并保管。拥有这些单词即可恢复账户。请勿分享或上传。</p>
      <ol className="mnemonic-grid" aria-label="助记词">
        {value.mnemonic.split(" ").map((word, index) => (
          <li key={index}>
            <span>{index + 1}</span>
            <strong>{word}</strong>
          </li>
        ))}
      </ol>
      <p className="muted">
        恢复方式：{value.path}
        {value.recoveryKind === STANDARD ? " · 无额外 BIP39 口令" : ""}
      </p>
      <p className="muted">对应地址：{value.address}</p>
    </div>
  );
}

export function MnemonicWallets() {
  const [wallets, setWallets] = useState<LocalWallet[]>([]);
  const [name, setName] = useState("我的钱包");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [wordCount, setWordCount] = useState(12);
  const [draft, setDraft] = useState<MnemonicDraft>();
  const draftID = useRef<string | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [visible, setVisible] = useState(true);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [revealID, setRevealID] = useState("");
  const [unlockPassword, setUnlockPassword] = useState("");
  const [revealed, setRevealed] = useState<MnemonicBackup & { id: string }>();
  const [restoreName, setRestoreName] = useState("恢复的钱包");
  const [restoreWords, setRestoreWords] = useState("");
  const [restorePassword, setRestorePassword] = useState("");
  const [restoreConfirmation, setRestoreConfirmation] = useState("");
  const [restoreKind, setRestoreKind] = useState<RecoveryKind>(STANDARD);
  const [importPassword, setImportPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = async () => setWallets(await desktop()!.wallets());
  useEffect(() => {
    let active = true;
    void desktop()
      ?.wallets()
      .then((items) => {
        if (active) setWallets(items);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    const hide = () => {
      setVisible(false);
      setRevealed(undefined);
      setUnlockPassword("");
    };
    window.addEventListener("blur", hide);
    const hidden = () => {
      if (document.hidden) hide();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      active = false;
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hidden);
      if (draftID.current)
        void desktop()
          ?.discardMnemonicWallet(draftID.current)
          .catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(
      () => {
        void desktop()
          ?.discardMnemonicWallet(draft.draftID)
          .catch(() => {});
        draftID.current = undefined;
        setDraft(undefined);
        setAnswers(["", "", ""]);
        setError("助记词备份已过期，请重新创建。");
      },
      Math.max(0, draft.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [draft]);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(
      () => setRevealed(undefined),
      Math.max(0, revealed.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [revealed]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="settings-stack">
      <Card title="离线钱包" action={<Badge tone="good">无需节点</Badge>}>
        <p className="wallet-intro">
          无需节点即可创建助记词钱包。先备份并确认助记词，再保存到本机；钱包密码用于本机加密。
        </p>
        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="banner notice" role="status">
            {notice}
          </p>
        )}
        {!draft ? (
          <form
            className="wallet-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (password !== confirmation) {
                setError("两次输入的密码不一致");
                return;
              }
              const input = { name, password, wordCount };
              setPassword("");
              setConfirmation("");
              void run(async () => {
                const value = await desktop()!.prepareMnemonicWallet(input);
                draftID.current = value.draftID;
                setDraft(value);
                setConfirming(false);
                setVisible(true);
                setAnswers(["", "", ""]);
              });
            }}
          >
            <label className="field">
              钱包名称
              <input
                required
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="field">
              助记词数量
              <select
                value={wordCount}
                onChange={(e) => setWordCount(Number(e.target.value))}
                disabled={busy}
              >
                <option value={12}>12 个单词</option>
                <option value={24}>24 个单词</option>
              </select>
            </label>
            <label className="field">
              钱包密码
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 12 个字符"
                disabled={busy}
              />
            </label>
            <label className="field">
              确认钱包密码
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                disabled={busy}
              />
            </label>
            <button
              className="primary"
              disabled={
                !desktop()?.prepareMnemonicWallet ||
                busy ||
                !name.trim() ||
                password.length < 12 ||
                !confirmation
              }
            >
              {busy ? "处理中…" : "生成助记词"}
            </button>
          </form>
        ) : (
          <div className="mnemonic-workflow">
            <h3>{confirming ? "确认助记词备份" : "备份助记词"}</h3>
            <p>尚未保存钱包。请在五分钟内完成备份确认。</p>
            {!confirming ? (
              <>
                {visible ? (
                  <Words value={draft} />
                ) : (
                  <p className="banner">
                    助记词已隐藏。确认周围环境后可重新显示。
                  </p>
                )}
                <div className="mnemonic-actions">
                  <button disabled={busy} onClick={() => setVisible(!visible)}>
                    {visible ? "隐藏助记词" : "显示助记词"}
                  </button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => {
                      setVisible(false);
                      setConfirming(true);
                    }}
                  >
                    已抄写，继续确认
                  </button>
                </div>
              </>
            ) : (
              <form
                className="mnemonic-confirm-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = {
                    draftID: draft.draftID,
                    answers: [...answers],
                  };
                  setAnswers(["", "", ""]);
                  void run(async () => {
                    await desktop()!.confirmMnemonicWallet(input);
                    draftID.current = undefined;
                    setDraft(undefined);
                    await load();
                    setNotice(
                      "钱包已创建，助记词备份已确认。仍可导出加密备份。",
                    );
                  });
                }}
              >
                {draft.challenge.map((index, i) => (
                  <label className="field" key={index}>
                    第 {index + 1} 个单词
                    <input
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={20}
                      required
                      disabled={busy}
                      value={answers[i]}
                      onChange={(e) =>
                        setAnswers((old) =>
                          old.map((s, j) => (j === i ? e.target.value : s)),
                        )
                      }
                    />
                  </label>
                ))}
                <button
                  className="primary"
                  disabled={busy || answers.some((s) => !s.trim())}
                >
                  确认备份并创建钱包
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirming(false);
                    setVisible(true);
                    setAnswers(["", "", ""]);
                  }}
                >
                  返回查看助记词
                </button>
              </form>
            )}
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await desktop()!.discardMnemonicWallet(draft.draftID);
                  draftID.current = undefined;
                  setDraft(undefined);
                  setAnswers(["", "", ""]);
                  setNotice("本次创建已取消，未保存钱包。");
                })
              }
            >
              取消本次创建
            </button>
          </div>
        )}
        <p className="wallet-hint">
          创建账户不会自动获得创世资金或治理权限。给钱包命名“造物主”不会改变它的公钥或权限。
        </p>
      </Card>
      <Card title="我的钱包">
        {!wallets.length ? (
          <Empty title="还没有本地钱包">
            创建钱包不需要 RPC、节点或网络配置。
          </Empty>
        ) : (
          wallets.map((wallet) => (
            <div key={wallet.id} className="wallet-account">
              <Details
                value={{
                  钱包名称: wallet.name,
                  钱包地址: wallet.address,
                  链上公钥: wallet.publicKey,
                  备份类型: kindName(wallet.recoveryKind),
                }}
              />
              <div className="button-row">
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await desktop()!.copyWalletAddress(wallet.id);
                      setNotice("钱包地址已复制。");
                    })
                  }
                >
                  复制地址
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await desktop()!.copyWalletAddress(wallet.id, true);
                      setNotice("链上公钥已复制。");
                    })
                  }
                >
                  复制链上公钥
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if ((await desktop()!.exportWallet(wallet.id)).saved)
                        setNotice("加密备份已导出，恢复时需要钱包密码。");
                    })
                  }
                >
                  导出加密备份
                </button>
                <button
                  disabled={busy || !desktop()?.revealWalletMnemonic}
                  onClick={() => {
                    setRevealID(wallet.id);
                    setUnlockPassword("");
                    setRevealed(undefined);
                  }}
                >
                  备份助记词
                </button>
              </div>
              {revealID === wallet.id && !revealed && (
                <form
                  className="mnemonic-unlock"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const input = { id: wallet.id, password: unlockPassword };
                    setUnlockPassword("");
                    void run(async () => {
                      const value =
                        await desktop()!.revealWalletMnemonic(input);
                      setRevealed({ ...value, id: wallet.id });
                    });
                  }}
                >
                  <label className="field">
                    解锁助记词的钱包密码
                    <input
                      type="password"
                      required
                      autoComplete="off"
                      value={unlockPassword}
                      onChange={(e) => setUnlockPassword(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <button disabled={busy || !unlockPassword}>
                    解锁并显示助记词
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRevealID("");
                      setUnlockPassword("");
                    }}
                  >
                    取消
                  </button>
                </form>
              )}
              {revealed?.id === wallet.id && (
                <div className="mnemonic-workflow">
                  <p>助记词将在一分钟后隐藏；切换窗口也会隐藏。</p>
                  <Words value={revealed} />
                  <button
                    onClick={() => {
                      setRevealed(undefined);
                      setRevealID("");
                    }}
                  >
                    完成并隐藏
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </Card>
      <Card title="通过助记词恢复钱包">
        <form
          className="mnemonic-restore-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (restorePassword !== restoreConfirmation) {
              setError("两次恢复密码不一致");
              return;
            }
            const input = {
              name: restoreName,
              password: restorePassword,
              mnemonic: restoreWords,
              recoveryKind: restoreKind,
            };
            setRestoreWords("");
            setRestorePassword("");
            setRestoreConfirmation("");
            void run(async () => {
              await desktop()!.restoreMnemonicWallet(input);
              await load();
              setNotice("钱包已从助记词恢复，请核对地址。");
            });
          }}
        >
          <label className="field">
            恢复类型
            <select
              value={restoreKind}
              onChange={(e) => setRestoreKind(e.target.value as RecoveryKind)}
              disabled={busy}
            >
              <option value={STANDARD}>
                标准助记词钱包（BIP39 / SLIP-0010）
              </option>
              <option value={LEGACY}>旧版钱包 24 词备份（保持原地址）</option>
            </select>
          </label>
          <label className="field">
            恢复钱包名称
            <input
              maxLength={48}
              required
              value={restoreName}
              onChange={(e) => setRestoreName(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="field">
            助记词
            <textarea
              required
              rows={3}
              maxLength={2048}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={restoreWords}
              onChange={(e) => setRestoreWords(e.target.value)}
              disabled={busy}
              placeholder="按顺序输入，用空格分隔"
            />
          </label>
          <label className="field">
            设置恢复钱包密码
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              required
              value={restorePassword}
              onChange={(e) => setRestorePassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="field">
            确认恢复钱包密码
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              required
              value={restoreConfirmation}
              onChange={(e) => setRestoreConfirmation(e.target.value)}
              disabled={busy}
            />
          </label>
          <p className="wallet-hint">
            请使用备份时标注的恢复类型。标准钱包使用
            m/44'/501'/0'/0'，不使用额外 BIP39 口令；本机加密密码可重新设置。
          </p>
          <button
            className="primary"
            disabled={
              !desktop()?.restoreMnemonicWallet ||
              busy ||
              !restoreWords.trim() ||
              restorePassword.length < 12 ||
              !restoreConfirmation
            }
          >
            从助记词恢复
          </button>
        </form>
      </Card>
      <Card title="通过加密备份恢复钱包">
        <form
          className="wallet-form"
          onSubmit={(e) => {
            e.preventDefault();
            const saved = importPassword;
            setImportPassword("");
            void run(async () => {
              const result = await desktop()!.importWallet(saved);
              if (!result.canceled) {
                await load();
                setNotice("钱包已从加密备份恢复。");
              }
            });
          }}
        >
          <label className="field">
            备份密码
            <input
              type="password"
              required
              minLength={12}
              maxLength={256}
              autoComplete="off"
              value={importPassword}
              onChange={(e) => setImportPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button disabled={!desktop() || busy || importPassword.length < 12}>
            导入加密备份
          </button>
        </form>
      </Card>
    </div>
  );
}
