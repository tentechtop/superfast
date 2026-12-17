import type { ReactNode } from "react";
import { pretty, text } from "./api";
import type { Data } from "./api";
import { Icon } from "./Icons";

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "good" | "bad" | "neutral" | "warn";
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Card({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="card">
      <div className="card-heading">
        <h2>
          <span className="card-title-icon">
            <Icon
              name={
                title.includes("钱包")
                  ? "wallet"
                  : title.includes("配置")
                    ? "folder"
                    : title.includes("当前") || title === "节点列表"
                      ? "nodes"
                      : title.includes("控制")
                        ? "power"
                        : title.includes("观测")
                          ? "chart"
                          : title.includes("概览")
                            ? "chip"
                            : title.includes("网络")
                              ? "network"
                              : title.includes("日志")
                                ? "logs"
                                : "settings"
              }
              size={23}
            />
          </span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-symbol">◇</span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Details({ value }: { value: Data }) {
  return (
    <dl className="details">
      {Object.entries(value).map(([key, val]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd title={text(val)}>
            {typeof val === "object" && val !== null ? pretty(val) : text(val)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function Inspector({ value }: { value: unknown }) {
  return <pre className="inspector">{pretty(value)}</pre>;
}
export function Latency({ samples }: { samples: number[] }) {
  if (!samples.length)
    return (
      <Empty title="等待真实采样">
        连接节点后，每 3 秒读取一次本地最终确认耗时。
      </Empty>
    );
  const maximum = Math.max(1100, ...samples);
  const y = (value: number) => 160 - (value / maximum) * 130;
  const points = samples
    .map(
      (value, i) =>
        `${40 + (i / Math.max(samples.length - 1, 1)) * 630},${y(value)}`,
    )
    .join(" ");
  return (
    <div className="chart">
      <svg
        viewBox="0 0 700 190"
        role="img"
        aria-label="最终确认耗时，虚线为 1000 毫秒目标"
      >
        <line
          x1="40"
          x2="670"
          y1={y(1000)}
          y2={y(1000)}
          stroke="#c38d42"
          strokeDasharray="4 5"
        />
        <text x="40" y={y(1000) - 8}>
          1000 ms
        </text>
        <line x1="40" x2="670" y1="160" y2="160" stroke="#e3e8e4" />
        <polyline
          points={points}
          fill="none"
          stroke="#27824b"
          strokeWidth="2.5"
        />
        {samples.length === 1 && (
          <circle cx="40" cy={y(samples[0])} r="3" fill="#27824b" />
        )}
        <text x="40" y="185">
          最近 {samples.length} 次采样
        </text>
        <text x="590" y="185">
          最新 {samples.at(-1)} ms
        </text>
      </svg>
      <p>节点本地观测；四节点全体最终确认以独立验收报告为准。</p>
    </div>
  );
}
