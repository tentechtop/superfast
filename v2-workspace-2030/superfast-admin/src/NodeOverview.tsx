import type { NodeEntry } from "./api";
import { record, text } from "./api";
import { Badge, Card, Details, Latency } from "./components";
import type { Snapshot } from "./useSnapshot";

const memory = (value: unknown) =>
  typeof value === "number" && value > 0
    ? `${(value / 1048576).toFixed(1)} MB`
    : undefined;
export function NodeOverview({
  node,
  snapshot,
}: {
  node: NodeEntry;
  snapshot: Snapshot;
}) {
  const status = snapshot.data.getNodeStatus || {},
    health = snapshot.data.getHealth || {},
    metrics = snapshot.data.getMetrics || {};
  const consensus =
      snapshot.data.getConsensusStatus || record(status.consensus),
    latency = record(consensus.finality_latency);
  const connected = Boolean(
    snapshot.updated &&
    !snapshot.errors.some((s) => s.startsWith("getNodeStatus")),
  );
  return (
    <>
      <Card
        title="运行概览"
        action={
          <Badge
            tone={
              connected
                ? "good"
                : node.process.state === "failed"
                  ? "bad"
                  : "neutral"
            }
          >
            {connected
              ? health.ok
                ? "在线"
                : "等待共识"
              : node.process.owned
                ? "等待连接"
                : "已停止"}
          </Badge>
        }
      >
        {!connected && (
          <p className="overview-hint">
            {node.process.owned
              ? "正在等待节点返回运行数据。"
              : "节点未运行，可返回节点管理点击「开始」。"}
          </p>
        )}
        <div className="stats-grid overview-stats">
          {[
            ["最终确认高度", status.finalized_height, "同一区块最终确认"],
            [
              "本地确认耗时",
              latency.last_millis !== undefined
                ? `${text(latency.last_millis)} ms`
                : undefined,
              "最近一次本地观测",
            ],
            ["对等节点", status.known_peer_count, "已发现的网络节点"],
            ["待处理交易", health.mempool_size, "当前交易池"],
            ["节点内存", memory(metrics.runtime_rss_bytes), "节点进程"],
            ["执行调度槽", metrics.gomaxprocs, "当前运行配置"],
            [
              "运行时间",
              metrics.uptime_seconds !== undefined
                ? `${text(metrics.uptime_seconds)} 秒`
                : undefined,
              "本次进程启动后",
            ],
          ].map(([title, value, hint]) => (
            <div className="stat" key={String(title)}>
              <span>{text(title)}</span>
              <strong>{text(connected ? value : undefined)}</strong>
              <small>{text(hint)}</small>
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="最终确认观测"
        action={
          <span className="muted">
            {connected
              ? "每 3 秒更新"
              : snapshot.updated
                ? "连接中断，保留此前采样"
                : "等待真实采样"}
          </span>
        }
      >
        <Latency samples={snapshot.samples} />
      </Card>
      <details className="node-technical">
        <summary>节点信息</summary>
        <Details
          value={{
            网络: node.chainID,
            账本位置: node.dataDirectory,
            共识协议: "HotStuff-2",
            合约执行: "EVM / Solidity",
          }}
        />
      </details>
      {!connected && snapshot.errors.length > 0 && (
        <details className="connection-hint">
          <summary>连接诊断</summary>
          {snapshot.errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </details>
      )}
    </>
  );
}
