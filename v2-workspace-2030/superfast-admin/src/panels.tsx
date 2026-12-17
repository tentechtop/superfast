import { useEffect, useState } from "react";
import { api, list, parseExact, pretty, record, rpc, sfast, text } from "./api";
import type { Data, NodeEntry } from "./api";
import { Badge, Card, Details, Empty, Inspector } from "./components";

export function Peers({ data }: { data: Data }) {
  const peers = list(data.peers);
  return (
    <Card title={`节点网络 · ${peers.length} 个对等节点`}>
      {peers.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>节点身份</th>
                <th>连接状态</th>
                <th>角色</th>
                <th>地址</th>
                <th>高度</th>
              </tr>
            </thead>
            <tbody>
              {peers.map((peer) => (
                <tr key={text(peer.peer_id)}>
                  <td className="mono">{text(peer.peer_id)}</td>
                  <td>
                    <Badge tone={peer.connected ? "good" : "warn"}>
                      {peer.connected ? "已连接" : text(peer.status)}
                    </Badge>
                  </td>
                  <td>{text(peer.role)}</td>
                  <td className="mono">{text(peer.best_address)}</td>
                  <td>{text(peer.block_height)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="尚无对等节点">网络数据来自 getPeerNetwork。</Empty>
      )}
    </Card>
  );
}
export function Validators({ data }: { data: Data }) {
  const validators = list(data.validators);
  return (
    <Card title={`验证者 · ${validators.length}`}>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>验证者账户</th>
              <th>状态</th>
              <th>有效权益 / SFAST</th>
              <th>委托人数</th>
              <th>投票积分</th>
            </tr>
          </thead>
          <tbody>
            {validators.map((validator) => (
              <tr key={text(validator.validator_id)}>
                <td className="mono">{text(validator.account_address)}</td>
                <td>
                  <Badge
                    tone={validator.status === "active" ? "good" : "neutral"}
                  >
                    {text(validator.status)}
                  </Badge>
                </td>
                <td>{sfast(validator.effective_stake_lamports)}</td>
                <td>{text(validator.delegator_count)}</td>
                <td>{text(validator.vote_credits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!validators.length && <Empty title="尚无验证者数据" />}
    </Card>
  );
}
export function Explorer({ node }: { node: NodeEntry }) {
  const [kind, setKind] = useState("getTransaction");
  const [input, setInput] = useState("");
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      const value = input.trim();
      if (!value) throw new Error("请输入查询内容");
      if (kind === "getBlock" && !/^\d+$/.test(value))
        throw new Error("Slot 必须是非负整数");
      setResult(
        await rpc(node.id, kind, [kind === "getBlock" ? BigInt(value) : value]),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="链上查询">
      <form
        className="query-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setResult(undefined);
          }}
          aria-label="查询类型"
        >
          <option value="getTransaction">交易 / 执行回执</option>
          <option value="getBlock">区块 Slot</option>
        </select>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={kind === "getBlock" ? "输入 Slot" : "输入原生交易签名"}
          aria-label="查询内容"
        />
        <button className="primary" disabled={busy}>
          {busy ? "查询中…" : "查询"}
        </button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result === undefined ? (
        <Empty title="查看真实区块与执行回执">
          金额保留精确整数，合约事件来自已认证回执。
        </Empty>
      ) : (
        <Inspector value={result} />
      )}
    </Card>
  );
}
export function Logs({ node }: { node: NodeEntry }) {
  const [entries, setEntries] = useState<Data[]>([]);
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [level, setLevel] = useState("ALL");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const data = record(
          await api(`/api/nodes/${node.id}/logs`, { signal: abort.signal }),
        );
        if (abort.signal.aborted) return;
        setEntries(
          (data.entries as string[]).map((line) => {
            try {
              return record(parseExact(line));
            } catch {
              return { level: "UNKNOWN", msg: "日志写入中" };
            }
          }),
        );
        setPath(text(data.path));
        setError("");
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      }
      if (!abort.signal.aborted) timer = setTimeout(() => void poll(), 3000);
    };
    if (node.logsConfigured) void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [node.id, node.logsConfigured]);
  if (!node.logsConfigured)
    return (
      <Card title="运行日志">
        <Empty title="未配置本地日志目录">
          在节点清单中填写 logsDirectory，面板只读取该目录的 node.log。
        </Empty>
      </Card>
    );
  const visible = entries.filter(
    (entry) =>
      (level === "ALL" || entry.level === level) &&
      pretty(entry).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <Card
      title="运行日志"
      action={<span className="muted">最近 200 条 · 每 3 秒刷新</span>}
    >
      <div className="query-form">
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          aria-label="日志等级筛选"
        >
          {["ALL", "DEBUG", "INFO", "WARN", "ERROR"].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="搜索消息、request_id 或 tx_id"
          aria-label="搜索日志"
        />
      </div>
      <p className="path mono">{path}</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="log-list">
        {visible
          .slice()
          .reverse()
          .map((entry, index) => (
            <details key={index}>
              <summary>
                <time>{text(entry.time).slice(11, 23)}</time>
                <Badge
                  tone={
                    entry.level === "ERROR"
                      ? "bad"
                      : entry.level === "WARN"
                        ? "warn"
                        : "neutral"
                  }
                >
                  {text(entry.level)}
                </Badge>
                <span>{text(entry.msg)}</span>
              </summary>
              <Inspector value={entry} />
            </details>
          ))}
        {!visible.length && <Empty title="没有匹配的日志" />}
      </div>
    </Card>
  );
}
export function Pairing({ node }: { node: NodeEntry }) {
  const [data, setData] = useState<Data>({});
  const [image, setImage] = useState("");
  const [signed, setSigned] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const value = record(
          await rpc(node.id, "getValidatorPairing", [], abort.signal),
        );
        if (abort.signal.aborted) return;
        setData(value);
        setError("");
        if (value.state === "pending" && node.pairingConfigured) {
          const code = record(
            await api(`/api/nodes/${node.id}/pairing-code`, {
              signal: abort.signal,
            }),
          );
          if (!abort.signal.aborted) setImage(text(code.png_base64, ""));
        } else setImage("");
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      }
      if (!abort.signal.aborted) timer = setTimeout(() => void poll(), 5000);
    };
    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
      setImage("");
      setSigned("");
    };
  }, [node.id, node.pairingConfigured]);
  const complete = async () => {
    setBusy(true);
    setError("");
    try {
      const value = record(parseExact(signed));
      if ("private_key" in value || "seed" in value || "mnemonic" in value)
        throw new Error("只接受钱包签名响应，不能输入私钥或助记词");
      setResult(await rpc(node.id, "completeValidatorPairing", [value]));
      setSigned("");
      setImage("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="钱包与验证者绑定"
      action={<Badge>{text(data.state, "读取中")}</Badge>}
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!data.enabled ? (
        <Empty title="此节点未开启钱包绑定">
          验证者节点或关闭配对能力的节点不会生成配对码。
        </Empty>
      ) : (
        <>
          <div className="pairing-grid">
            {image ? (
              <img
                className="pairing-code"
                src={`data:image/png;base64,${image}`}
                alt="验证者钱包绑定二维码"
              />
            ) : (
              <Empty
                title={
                  data.state === "expired" ? "配对会话已过期" : "暂无可用配对码"
                }
              />
            )}
            <Details
              value={{
                状态: data.state,
                节点: data.node_name,
                身份: data.node_peer_id,
                验证者: data.validator_address,
                共识公钥: data.consensus_address,
                过期时间: data.expires_at_unix_millis
                  ? new Date(
                      Number(data.expires_at_unix_millis),
                    ).toLocaleString()
                  : undefined,
              }}
            />
          </div>
          <p className="notice">
            使用 superfast Wallet 扫码完成授权。配对码只保留在当前页面内存中。
          </p>
          <label className="field">
            钱包签名响应
            <textarea
              value={signed}
              onChange={(e) => setSigned(e.target.value)}
              placeholder="粘贴钱包生成的已签名 JSON 响应"
              spellCheck={false}
            />
          </label>
          <button
            className="primary"
            disabled={!signed.trim() || busy || data.state !== "pending"}
            onClick={() => void complete()}
          >
            {busy ? "校验中…" : "提交已签名响应"}
          </button>
          {result !== undefined && <Inspector value={result} />}
        </>
      )}
    </Card>
  );
}
