import type { ReactNode } from "react";
import type { NodeEntry } from "./api";
import type { DesktopInfo } from "./desktop";
import { desktop } from "./desktop";
import { Card, Empty } from "./components";
import { Explorer, Logs, Pairing, Peers, Validators } from "./panels";
import { Wallets } from "./Wallets";
import { NativeAssets } from "./NativeAssets";
import { Genesis } from "./Genesis";
import { ColdStart } from "./ColdStart";
import { NodeList } from "./NodeList";
import { NodeOverview } from "./NodeOverview";
import { useNodeControls } from "./useNodeControls";
import { useSnapshot } from "./useSnapshot";
import { Icon } from "./Icons";
import { RewardClaim } from "./RewardClaim";

export function NodeWorkspace({
  nodes,
  node,
  page,
  select,
  navigate,
  onImport,
  importing,
  onFirstRun,
  firstRunBusy,
  defaultNetwork,
  refresh,
  refreshVersion,
  notice,
  settings,
}: {
  nodes: NodeEntry[];
  node?: NodeEntry;
  page: string;
  select: (id: string) => void;
  navigate: (page: string) => void;
  onImport: () => void;
  importing: boolean;
  onFirstRun: () => void;
  firstRunBusy: boolean;
  defaultNetwork?: DesktopInfo["defaultNetwork"];
  refresh: () => void;
  refreshVersion: number;
  notice: (s: string) => void;
  settings: ReactNode;
}) {
  const controls = useNodeControls(nodes, refresh);
  const current = controls.nodes.find((n) => n.id === node?.id);
  const snapshot = useSnapshot(
    ["节点详情", "网络连接", "验证者"].includes(page) ? node?.id || "" : "",
    refreshVersion,
  );
  const manage = () => navigate("节点管理");
  const add = () => navigate("创建与加入");
  const show = (id: string) => {
    select(id);
    navigate("节点详情");
  };
  if (page === "设置") return settings;
  if (page === "钱包")
    return (
      <>
        <NativeAssets nodes={nodes} />
        <Wallets />
        {current && <Pairing key={current.id} node={current} />}
      </>
    );
  if (page === "创建与加入")
    return (
      <>
        <ColdStart
          refresh={refresh}
          notice={notice}
          onManage={manage}
          onImport={onImport}
          importing={importing}
        />
        <Genesis refresh={refresh} notice={notice} legacyOnly />
      </>
    );
  if (page === "节点管理")
    return (
      <NodeList
        nodes={controls.nodes}
        selectedID={node?.id}
        select={show}
        controls={controls.states}
        control={controls.control}
        action={
          <button className="primary" onClick={add}>
            <Icon name="nodes" size={16} />
            添加节点
          </button>
        }
        emptyAction={
          firstRunBusy ? (
            <p role="status">正在准备并启动节点…</p>
          ) : defaultNetwork?.available ? (
            <button
              className="primary"
              disabled={!desktop() || importing}
              onClick={onFirstRun}
            >
              加入默认网络并开始
            </button>
          ) : undefined
        }
      />
    );
  if (!current)
    return (
      <Card title={page}>
        <Empty title="还没有可查看的节点">
          创建或加入网络后，即可在这里查看运行数据。
        </Empty>
        <div className="button-row">
          <button className="primary" onClick={add}>
            添加节点
          </button>
        </div>
      </Card>
    );
  return (
    <>
      <div className="node-context">
        <button onClick={manage}>
          <Icon name="arrow" size={15} />
          {page === "节点详情" ? "返回节点列表" : "切换节点"}
        </button>
        <div>
          <strong>{current.name}</strong>
          <span>{current.rpc}</span>
        </div>
      </div>
      {page === "节点详情" ? (
        <NodeOverview node={current} snapshot={snapshot} />
      ) : page === "网络连接" ? (
        <Peers data={snapshot.data.getPeerNetwork || {}} />
      ) : page === "验证者" ? (
        <>
          <Validators data={snapshot.data.getValidatorSet || {}} />
          <RewardClaim
            key={current.id}
            node={current}
            data={snapshot.data.getValidatorSet || {}}
          />
        </>
      ) : page === "链上查询" ? (
        <Explorer key={current.id} node={current} />
      ) : page === "运行日志" ? (
        <Logs key={current.id} node={current} />
      ) : null}
    </>
  );
}
