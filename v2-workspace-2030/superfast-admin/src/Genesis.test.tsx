import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Genesis } from "./Genesis";
import type { GenesisNetwork } from "./desktop";

afterEach(() => {
  cleanup();
  delete window.superfastDesktop;
});

test("panel previews, signs, starts, exports and stops a network without JSON input", async () => {
  const network: GenesisNetwork = {
    id: "fresh",
    name: "My new network",
    state: "draft",
    chainID: "superfast-stage-test",
    chainIdentity: "identity-test",
    genesisHash: "genesis-test",
    genesisStartMillis: 1792240000000,
    treasuryPublicKey: "fixed-treasury",
    ownerPublicKey: "ordinary-owner",
    directory: "F:\\chosen\\new-network",
    running: 0,
    nodeIDs: ["1", "2", "3", "4"],
  };
  let prepared = false;
  const prepare = vi.fn(async () => {
    prepared = true;
    return { ...network };
  });
  const complete = vi.fn(async () => {
    network.state = "ready";
    return { ...network };
  });
  const control = vi.fn(async (_id: string, action: string) => {
    network.running = action === "start" ? 4 : 0;
    return { ...network };
  });
  const exported = vi.fn(async () => ({ saved: true }));
  window.superfastDesktop = {
    genesisNetworks: async () => (prepared ? [{ ...network }] : []),
    info: async () => ({ ledgerDirectory: "F:\\chosen" }),
    wallets: async () => [{ id: "owner", name: "Owner", address: "TOwner" }],
    prepareGenesis: prepare,
    completeGenesis: complete,
    controlGenesis: control,
    exportGenesis: exported,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  const notice = vi.fn();
  render(<Genesis refresh={vi.fn()} notice={notice} />);
  fireEvent.click(screen.getByRole("button", { name: "创建新网络" }));
  const name = await screen.findByLabelText("网络名称");
  fireEvent.change(name, { target: { value: "My new network" } });
  await waitFor(() =>
    expect(
      (screen.getByLabelText("节点归属钱包") as HTMLSelectElement).value,
    ).toBe("owner"),
  );
  fireEvent.click(screen.getByRole("button", { name: "生成并预览创世配置" }));
  await screen.findByText("identity-test");
  expect(prepare).toHaveBeenCalledWith({
    name: "My new network",
    walletID: "owner",
  });
  expect(control).not.toHaveBeenCalled();
  expect(
    (
      screen.getByRole("button", {
        name: "签名并完成创建",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText("归属钱包密码"), {
    target: { value: "test-password-only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "签名并完成创建" }));
  await screen.findByRole("button", { name: "启动创世网络" });
  expect(complete).toHaveBeenCalledWith({
    id: "fresh",
    password: "test-password-only",
  });
  expect(control).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "启动创世网络" }));
  await waitFor(() => expect(control).toHaveBeenCalledWith("fresh", "start"));
  await screen.findByText("4/4 节点运行", { selector: ".badge" });
  fireEvent.click(screen.getByRole("button", { name: "导出公开网络清单" }));
  await waitFor(() => expect(exported).toHaveBeenCalledWith("fresh"));
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "安全停止全部节点",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "安全停止全部节点" }));
  await waitFor(() => expect(control).toHaveBeenCalledWith("fresh", "stop"));
});

test("pending draft can be resumed and wrong password is cleared", async () => {
  const draft = {
    id: "draft",
    state: "draft",
    name: "Saved draft",
    running: 0,
    nodeIDs: [],
    chainID: "chain",
    chainIdentity: "identity",
    genesisHash: "hash",
    genesisStartMillis: 1792240000000,
    directory: "F:\\selected",
    treasuryPublicKey: "fixed",
    ownerPublicKey: "owner",
  };
  window.superfastDesktop = {
    genesisNetworks: async () => [draft],
    info: async () => ({}),
    wallets: async () => [],
    completeGenesis: vi.fn(async () => {
      throw new Error("密码错误");
    }),
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  const notice = vi.fn();
  render(<Genesis refresh={vi.fn()} notice={notice} />);
  await screen.findByLabelText("归属钱包密码");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText("归属钱包密码"), {
    target: { value: "bad password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "签名并完成创建" }));
  await waitFor(() => expect(notice).toHaveBeenCalledWith("密码错误"));
  expect(
    (screen.getByLabelText("归属钱包密码") as HTMLInputElement).value,
  ).toBe("");
});
