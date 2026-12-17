import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ColdStart } from "./ColdStart";
import type { BootstrapNetwork, DesktopBridge } from "./desktop";
afterEach(() => {
  cleanup();
  delete window.superfastDesktop;
});

test("completed setup offers management and export without duplicate runtime controls", async () => {
  const network: BootstrapNetwork = {
    id: "ready",
    name: "Ready network",
    state: "ready",
    walletID: "wallet",
    stakerPublicKey: "public-staker",
    chainID: "superfast-stage-ready",
    chainIdentity: "public-chain",
    directory: "D:/network",
    registered: 4,
    minValidators: 4,
    nodes: [],
  };
  const manage = vi.fn(),
    exported = vi.fn(async () => ({ saved: true }));
  window.superfastDesktop = {
    bootstrapNetworks: async () => [network],
    wallets: async () => [],
    info: async () => ({ ledgerDirectory: "D:/network" }),
    createBootstrap: async () => network,
    exportBootstrap: exported,
  } as unknown as DesktopBridge;
  render(<ColdStart refresh={() => {}} notice={() => {}} onManage={manage} />);
  await screen.findByText("创世已完成");
  expect(
    screen.queryByRole("button", { name: /^(开始|停止|运行节点|安全停止)/ }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "管理节点" }));
  expect(manage).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "导出公开网络清单" }));
  await waitFor(() => expect(exported).toHaveBeenCalledWith("ready"));
});

test("creates one node and lets the next node choose another ledger directory", async () => {
  let directory = "D:\\first-ledger";
  let items: BootstrapNetwork[] = [];
  const create = vi.fn(async () => {
    const network: BootstrapNetwork = {
      id: "network",
      name: "My network",
      state: "awaiting",
      walletID: "wallet",
      stakerPublicKey: "public-staker",
      chainID: "superfast-stage-synthetic",
      chainIdentity: "",
      directory: "D:\\network",
      registered: 0,
      minValidators: 4,
      nodes: [
        {
          id: "one",
          name: "Node 1",
          peerID: "peer-one",
          validatorPublicKey: "validator-one",
          registered: false,
          running: false,
          rpc: "http://127.0.0.1:21001/",
          dataDirectory: directory,
        },
      ],
    };
    items = [network];
    return network;
  });
  const join = vi.fn(async () => {
    items = [
      {
        ...items[0],
        nodes: [
          ...items[0].nodes,
          {
            ...items[0].nodes[0],
            id: "two",
            name: "Node 2",
            dataDirectory: directory,
          },
        ],
      },
    ];
    return items[0];
  });
  window.superfastDesktop = {
    bootstrapNetworks: async () => items,
    wallets: async () => [
      {
        id: "wallet",
        name: "Shared creator",
        address: "Tpublic",
        publicKey: "public-staker",
        createdAt: "now",
      },
    ],
    info: async () => ({ ledgerDirectory: directory }),
    createBootstrap: create,
    joinBootstrap: join,
    bootstrapConnection: async () => "public connection",
    chooseLedgerDirectory: async () => {
      directory = "E:\\second-ledger";
      return { directory };
    },
  } as unknown as DesktopBridge;
  render(<ColdStart refresh={() => {}} notice={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "创建新网络" }));
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "只创建第一个节点",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "只创建第一个节点" }));
  await screen.findByText("Node 1");
  expect(create).toHaveBeenCalledTimes(1);
  expect(items[0].nodes).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "添加下一个节点" }));
  await screen.findByLabelText("网络连接信息");
  fireEvent.click(screen.getByRole("button", { name: "为此节点选择目录" }));
  await screen.findByText("此新节点账本位置：E:\\second-ledger");
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "创建一个节点并加入",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "创建一个节点并加入" }));
  await screen.findByText("Node 2");
  expect(join).toHaveBeenCalledWith({ connection: "public connection" });
  expect(items[0].nodes[0].dataDirectory).toBe("D:\\first-ledger");
  expect(items[0].nodes[1].dataDirectory).toBe("E:\\second-ledger");
});

test("fourth separate signature clears password while awaiting verified genesis", async () => {
  let finish!: (value: BootstrapNetwork) => void;
  let network: BootstrapNetwork = {
    id: "network",
    name: "My network",
    state: "awaiting",
    walletID: "wallet",
    stakerPublicKey: "public-staker",
    chainID: "superfast-stage-synthetic",
    chainIdentity: "",
    directory: "D:\\network",
    registered: 3,
    minValidators: 4,
    nodes: Array.from({ length: 4 }, (_, i) => ({
      id: String(i),
      name: `Node ${i + 1}`,
      peerID: `peer-${i}`,
      validatorPublicKey: `validator-${i}`,
      registered: i < 3,
      running: true,
      rpc: `http://127.0.0.1:${21001 + i}/`,
      dataDirectory: `D:\\ledger-${i}`,
    })),
  };
  const register = vi.fn(
    () =>
      new Promise<BootstrapNetwork>((r) => {
        finish = r;
      }),
  );
  const notice = vi.fn();
  window.superfastDesktop = {
    bootstrapNetworks: async () => [network],
    wallets: async () => [],
    info: async () => ({ ledgerDirectory: "D:\\ledger" }),
    registerBootstrap: register,
    createBootstrap: async () => network,
  } as unknown as DesktopBridge;
  render(<ColdStart refresh={() => {}} notice={notice} />);
  fireEvent.click(await screen.findByRole("button", { name: "登记 Node 4" }));
  fireEvent.change(screen.getByLabelText("钱包密码"), {
    target: { value: "synthetic-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "确认登记" }));
  expect((screen.getByLabelText("钱包密码") as HTMLInputElement).value).toBe(
    "",
  );
  expect(register).toHaveBeenCalledWith({
    id: "network",
    nodeID: "3",
    password: "synthetic-password",
  });
  network = {
    ...network,
    state: "ready",
    registered: 4,
    nodes: network.nodes.map((n) => ({ ...n, registered: true })),
  };
  finish(network);
  await screen.findByText("创世已完成");
  expect(notice).toHaveBeenCalledWith(expect.stringContaining("首次最终确认"));
});
