import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NativeAssets } from "./NativeAssets";
import type { DesktopBridge, TransferQuote } from "./desktop";
import type { NodeEntry } from "./api";
afterEach(() => {
  cleanup();
  delete window.superfastDesktop;
});
const node = (id: string): NodeEntry => ({
  id,
  name: id,
  rpc: "http://127.0.0.1:20000/",
  logsConfigured: false,
  pairingConfigured: false,
  process: { configurable: true, owned: false, state: "stopped" },
});
const wallet = {
  id: "wallet",
  name: "Wallet A",
  publicKey: "public-A",
  address: "Tpublic-A",
  createdAt: "",
};
const snapshot = (id = "node1", key = "public-A") => ({
  nodeID: id,
  publicKey: key,
  chainID: "test-chain",
  chainIdentity: "identity",
  exists: true,
  transferable: true,
  balance_lamports: "9007199254740993",
  spendable_lamports: "9007199253850113",
  rent_reserve_lamports: "890880",
  refreshedAt: Date.now(),
});
const quote: TransferQuote = {
  quoteID: "quote",
  nodeID: "node1",
  walletID: "wallet",
  intent: {
    format: "superfast.native-transfer.v1",
    requestID: "quote",
    chainID: "test-chain",
    chainIdentity: "identity",
    from: "public-A",
    to: "public-B",
    amountLamports: "1",
    feeLamports: "5000",
    recentBlockhash: "block",
    expiresAt: Date.now() + 60000,
  },
};
function bridge(extra: Record<string, unknown> = {}) {
  window.superfastDesktop = {
    wallets: async () => [wallet],
    walletSnapshot: async () => snapshot(),
    walletHistory: async () => ({
      records: [],
      local: [],
      hasMore: false,
      nextCursor: "",
    }),
    walletQuote: async () => quote,
    walletCancel: async () => ({ canceled: true }),
    ...extra,
  } as unknown as DesktopBridge;
}
test("history without a valid submission time shows unknown instead of the Unix epoch", async () => {
  const known = 1792924971793;
  bridge({
    walletHistory: async () => ({
      records: ["0", "18446744073709551615", String(known)].map((time, i) => ({
        signature: `history-${i}`,
        direction: "outgoing",
        kind: "transfer",
        amount_lamports: "1",
        fee_lamports: "5000",
        block_height: "270",
        slot: "273",
        state: "finalized",
        submit_time_unix_milli: time,
        counterparty: "public-B",
      })),
      local: [],
      hasMore: false,
      nextCursor: "",
    }),
  });
  render(<NativeAssets nodes={[node("node1")]} />);
  await screen.findByText("history-0");
  expect(screen.getAllByText("提交时间：未知")).toHaveLength(2);
  expect(
    screen.getByText(`提交时间：${new Date(known).toLocaleString()}`),
  ).toBeTruthy();
  expect(screen.queryByText(/1970/)).toBeNull();
});
test("browser defaults to the unpublished stable candidate and requires an explicit Flask choice", async () => {
  delete window.superfastDesktop;
  render(<NativeAssets nodes={[node("node1")]} />);
  expect(
    (screen.getByLabelText("MetaMask 接入方式") as HTMLSelectElement).value,
  ).toBe("stable");
  expect(screen.getByText("连接 MetaMask SFAST")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toContain("尚未发布");
  fireEvent.change(screen.getByLabelText("MetaMask 接入方式"), {
    target: { value: "flask" },
  });
  expect(screen.getByText("连接 MetaMask 开发 Snap")).toBeTruthy();
  expect(screen.queryByText("连接 MetaMask SFAST")).toBeNull();
});
test("transfer review shows full recipient and exact fees, clears password, blocks duplicate clicks and distinguishes unknown outcome", async () => {
  let finish: (v: unknown) => void = () => {};
  const send = vi.fn(
    () =>
      new Promise((r) => {
        finish = r;
      }),
  );
  bridge({ walletSend: send });
  render(<NativeAssets nodes={[node("node1")]} />);
  await screen.findByText(/9,007,199.254740993/);
  fireEvent.change(screen.getByLabelText("收款地址"), {
    target: { value: "Tpublic-B" },
  });
  fireEvent.change(screen.getByLabelText("转账金额"), {
    target: { value: "0.000000001" },
  });
  fireEvent.click(screen.getByText("预估手续费并核对"));
  await screen.findByRole("region", { name: "确认原生转账" });
  expect(screen.getByText(/完整收款地址：Tpublic-B/)).toBeTruthy();
  expect(screen.getByText(/5000 lamports/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("解锁钱包密码"), {
    target: { value: "synthetic-password" },
  });
  fireEvent.click(screen.getByText("确认并解锁签名"));
  fireEvent.click(screen.getByText("确认并解锁签名"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(
    (screen.getByLabelText("解锁钱包密码") as HTMLInputElement).value,
  ).toBe("");
  finish({
    id: "quote",
    signature: "public-txid",
    state: "unknown",
    intent: quote.intent,
    createdAt: Date.now(),
  });
  expect((await screen.findByRole("status")).textContent).toContain("结果未知");
  await waitFor(() =>
    expect(screen.queryByLabelText("解锁钱包密码")).toBeNull(),
  );
});
test("switching network drops old balance, passwords and stale asynchronous results", async () => {
  let complete: (v: unknown) => void = () => {};
  bridge({
    walletSnapshot: ({ nodeID }: { nodeID: string }) =>
      nodeID === "node1"
        ? new Promise((r) => {
            complete = r;
          })
        : Promise.resolve(snapshot("node2", "public-A")),
  });
  render(<NativeAssets nodes={[node("node1"), node("node2")]} />);
  await screen.findByLabelText("收款地址");
  fireEvent.change(screen.getByLabelText("钱包网络节点"), {
    target: { value: "node2" },
  });
  await screen.findByText(/9,007,199.254740993/);
  complete({ ...snapshot(), balance_lamports: "123456789" });
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByText(/0.123456789 SFAST/)).toBeNull();
});
test("unavailable RPC does not render a false zero balance or enable transfer", async () => {
  bridge({
    walletSnapshot: async () => {
      throw new Error("RPC timeout");
    },
  });
  render(<NativeAssets nodes={[node("node1")]} />);
  await screen.findByText("RPC timeout");
  expect(screen.getByText("余额尚不可用，不代表零余额。")).toBeTruthy();
  expect(
    (screen.getByText("预估手续费并核对") as HTMLButtonElement).disabled,
  ).toBe(true);
});
