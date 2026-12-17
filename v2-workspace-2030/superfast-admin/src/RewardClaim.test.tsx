import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { RewardClaim, rewardLamports } from "./RewardClaim";
import type { DesktopBridge } from "./desktop";
afterEach(() => {
  cleanup();
  delete window.superfastDesktop;
});
test("reward amount conversion preserves uint64 precision and rejects exponent/extra decimals", () => {
  expect(rewardLamports("9007199254.740993123")).toBe("9007199254740993123");
  for (const value of ["1e9", "-1", "0", "0.0000000001", "18446744074"])
    expect(() => rewardLamports(value)).toThrow();
});
test("reward confirmation uses its own node and quote, clears password and reports finality accurately", async () => {
  let complete: (v: unknown) => void = () => {};
  const claim = vi.fn(() => new Promise((r) => (complete = r)));
  window.superfastDesktop = {
    wallets: async () => [
      {
        id: "wallet",
        name: "Owner",
        publicKey: "public-owner",
        address: "T-owner",
      },
    ],
    rewardQuote: async () => ({
      quoteID: "quote",
      nodeID: "node",
      walletID: "wallet",
      stakerAddress: "public-owner",
      validatorAddress: "validator",
      chainID: "stage-test",
      chainIdentity: "identity",
      availableLamports: "1000000001",
      expiresAt: Date.now() + 60000,
    }),
    claimRewards: claim,
  } as unknown as DesktopBridge;
  render(
    <RewardClaim
      node={{
        id: "node",
        name: "Node",
        rpc: "http://127.0.0.1:22000/",
        logsConfigured: false,
        pairingConfigured: false,
        process: { configurable: true, owned: true, state: "running" },
      }}
      data={{
        validators: [
          { account_address: "validator", staker_address: "public-owner" },
        ],
      }}
    />,
  );
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "查询可领取奖励",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "查询可领取奖励" }));
  await screen.findByLabelText("奖励领取钱包密码");
  fireEvent.change(screen.getByLabelText("奖励领取钱包密码"), {
    target: { value: "synthetic-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "签署并领取奖励" }));
  expect(
    (screen.getByLabelText("奖励领取钱包密码") as HTMLInputElement).value,
  ).toBe("");
  expect(claim).toHaveBeenCalledWith({
    quoteID: "quote",
    password: "synthetic-password",
    amountLamports: "1000000001",
  });
  fireEvent.click(screen.getByRole("button", { name: "签署并领取奖励" }));
  expect(claim).toHaveBeenCalledTimes(1);
  complete({
    signature: "signed-transaction",
    finalized: false,
    amountLamports: "1000000001",
  });
  expect((await screen.findByRole("status")).textContent).toContain(
    "等待最终确认",
  );
  expect(screen.queryByLabelText("奖励领取钱包密码")).toBeNull();
});
