import type { ReactNode } from "react";
import type { NodeEntry } from "./api";
import type { NodeAction, NodeControlState } from "./useNodeControls";
import { Badge, Card, Empty } from "./components";
import { Icon } from "./Icons";

export function NodeList({
  nodes,
  selectedID,
  select,
  control,
  controls,
  action,
  emptyAction,
}: {
  nodes: NodeEntry[];
  selectedID?: string;
  select: (id: string) => void;
  control: (node: NodeEntry, action: NodeAction) => Promise<void>;
  controls: Record<string, NodeControlState>;
  action?: ReactNode;
  emptyAction?: ReactNode;
}) {
  const groups = new Map<string, NodeEntry[]>();
  for (const node of nodes) {
    const key = node.chainID || "未标注网络";
    groups.set(key, [...(groups.get(key) || []), node]);
  }
  return (
    <Card
      title="节点列表"
      action={
        <div className="node-list-toolbar">
          <span className="muted">
            {nodes.length} 个节点 ·{" "}
            {nodes.filter((n) => n.process.state === "running").length} 个运行中
          </span>
          {action}
        </div>
      }
    >
      {nodes.length ? (
        <div className="node-list-body">
          {[...groups].map(([network, entries]) => (
            <section className="node-network-group" key={network}>
              <div className="node-network-heading">
                <Icon name="network" size={16} />
                <span title={network}>{network}</span>
                {groups.size > 1 && (
                  <span className="muted">{entries.length} 个节点</span>
                )}
              </div>
              <ul className="node-card-grid" aria-label={`${network} 的节点`}>
                {entries.map((entry) => {
                  const selected = entry.id === selectedID,
                    pending =
                      controls[entry.id]?.pending ||
                      (entry.process.state === "starting"
                        ? "start"
                        : entry.process.state === "stopping"
                          ? "stop"
                          : undefined),
                    failed =
                      entry.process.state === "failed" ||
                      Boolean(
                        controls[entry.id]?.error && !entry.process.owned,
                      );
                  const error = pending
                    ? undefined
                    : controls[entry.id]?.error || entry.process.error;
                  return (
                    <li key={entry.id}>
                      <article
                        className={`node-choice-card ${selected ? "selected" : ""}`}
                        aria-label={entry.name}
                      >
                        <div className="node-card-top">
                          <span className="node-card-icon">
                            <Icon name="nodes" size={22} />
                          </span>
                          <Badge
                            tone={
                              pending
                                ? "warn"
                                : entry.process.owned
                                  ? "good"
                                  : failed
                                    ? "bad"
                                    : "neutral"
                            }
                          >
                            {pending === "restart"
                              ? "重启中…"
                              : pending === "start"
                                ? "启动中…"
                                : pending === "stop"
                                  ? "停止中…"
                                  : entry.process.owned
                                    ? "运行中"
                                    : failed
                                      ? "节点异常"
                                      : "已停止"}
                          </Badge>
                        </div>
                        <h3 className="node-card-name">{entry.name}</h3>
                        <div className="node-card-field">
                          <span>RPC 地址</span>
                          <span title={entry.rpc}>{entry.rpc}</span>
                        </div>
                        <div className="node-card-field">
                          <span>账本位置</span>
                          <span title={entry.dataDirectory}>
                            {entry.dataDirectory || "未提供账本目录"}
                          </span>
                        </div>
                        {error && (
                          <p className="node-control-error" role="alert">
                            {error}
                          </p>
                        )}
                        {!entry.process.configurable &&
                          !entry.process.owned && (
                            <p className="muted">此节点由外部程序管理</p>
                          )}
                        <div className="node-card-footer">
                          <button
                            className="primary"
                            aria-label={`开始 ${entry.name}`}
                            disabled={
                              !!pending ||
                              entry.process.owned ||
                              !entry.process.configurable
                            }
                            onClick={() => void control(entry, "start")}
                          >
                            <Icon name="power" size={15} />
                            {pending === "start" ? "启动中…" : "开始"}
                          </button>
                          <button
                            className="danger"
                            aria-label={`停止 ${entry.name}`}
                            disabled={!!pending || !entry.process.owned}
                            onClick={() => void control(entry, "stop")}
                          >
                            {pending === "stop" ? "停止中…" : "停止"}
                          </button>
                          <button
                            aria-label={`重启 ${entry.name}`}
                            disabled={
                              !!pending ||
                              !entry.process.owned ||
                              !entry.process.configurable
                            }
                            onClick={() => void control(entry, "restart")}
                          >
                            {pending === "restart" ? "重启中…" : "重启"}
                          </button>
                          <button
                            className="node-detail-button"
                            aria-label={`查看节点 ${entry.name}`}
                            aria-pressed={selected}
                            onClick={() => select(entry.id)}
                          >
                            详情
                            <Icon name="arrow" size={14} />
                          </button>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="node-list-empty">
          <Empty title="还没有配置节点">
            点击「添加节点」创建新网络或加入已有网络。
          </Empty>
          {emptyAction}
        </div>
      )}
    </Card>
  );
}
