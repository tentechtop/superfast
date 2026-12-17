import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import App from "./App";
import { Wallets } from "./Wallets";
import { authorize } from "./api";
const words =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
afterEach(() => {
  cleanup();
  authorize("");
  vi.unstubAllGlobals();
  delete window.superfastDesktop;
});
test("offline creation displays mnemonic then requires backup confirmation before saving", async () => {
  authorize("offline-session");
  const account = {
    id: "local",
    name: "我的钱包",
    address: "Tpublic-address",
    publicKey: "public-address",
    createdAt: new Date().toISOString(),
    recoveryKind: "bip39-slip10-ed25519",
  };
  let created = false;
  const prepare = vi.fn(async () => ({
    draftID: "draft",
    mnemonic: words,
    address: account.address,
    publicKey: account.publicKey,
    recoveryKind: account.recoveryKind,
    path: "m/44'/501'/0'/0'",
    expiresAt: Date.now() + 300000,
    challenge: [0, 3, 11],
  }));
  const confirm = vi.fn(async () => {
    created = true;
    return account;
  });
  window.superfastDesktop = {
    info: async () => ({ defaultNetwork: { available: false } }),
    wallets: async () => (created ? [account] : []),
    prepareMnemonicWallet: prepare,
    confirmMnemonicWallet: confirm,
    discardMnemonicWallet: vi.fn(async () => ({ discarded: true })),
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    return new Response('{"nodes":[]}');
  });
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "钱包" }));
  await screen.findByText("还没有本地钱包");
  fireEvent.change(screen.getByLabelText("钱包密码"), {
    target: { value: "local-test-password-28" },
  });
  fireEvent.change(screen.getByLabelText("确认钱包密码"), {
    target: { value: "local-test-password-28" },
  });
  fireEvent.click(screen.getByRole("button", { name: "生成助记词" }));
  expect(await screen.findByRole("list", { name: "助记词" })).toBeTruthy();
  expect(prepare).toHaveBeenCalledWith({
    name: "我的钱包",
    password: "local-test-password-28",
    wordCount: 12,
  });
  expect(confirm).not.toHaveBeenCalled();
  expect(screen.getByText("还没有本地钱包")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "已抄写，继续确认" }));
  expect(screen.queryByRole("list", { name: "助记词" })).toBeNull();
  for (const [label, value] of [
    ["第 1 个单词", "abandon"],
    ["第 4 个单词", "abandon"],
    ["第 12 个单词", "about"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "确认备份并创建钱包" }));
  await screen.findByText(account.address);
  expect(confirm).toHaveBeenCalledWith({
    draftID: "draft",
    answers: ["abandon", "abandon", "about"],
  });
  expect((screen.getByLabelText("钱包密码") as HTMLInputElement).value).toBe(
    "",
  );
  expect(screen.queryByRole("list", { name: "助记词" })).toBeNull();
  await waitFor(() =>
    expect(requests.every((url) => url === "/api/nodes")).toBe(true),
  );
});
test("existing wallet backup explicitly labels legacy recovery and hides on window blur", async () => {
  const account = {
    id: "legacy",
    name: "Existing",
    address: "Tlegacy",
    publicKey: "legacy",
    createdAt: new Date().toISOString(),
  };
  const reveal = vi.fn(async () => ({
    mnemonic: words + " " + words,
    address: account.address,
    recoveryKind: "superfast-raw-seed-words-v1",
    path: "raw seed",
    expiresAt: Date.now() + 60000,
  }));
  window.superfastDesktop = {
    wallets: async () => [account],
    revealWalletMnemonic: reveal,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  render(<Wallets />);
  fireEvent.click(await screen.findByRole("button", { name: "备份助记词" }));
  fireEvent.change(screen.getByLabelText("解锁助记词的钱包密码"), {
    target: { value: "existing-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "解锁并显示助记词" }));
  await screen.findByRole("list", { name: "助记词" });
  expect(reveal).toHaveBeenCalledWith({
    id: "legacy",
    password: "existing-password",
  });
  expect(screen.getByText(/恢复这组单词时请选择/)).toBeTruthy();
  fireEvent(window, new Event("blur"));
  expect(screen.queryByRole("list", { name: "助记词" })).toBeNull();
  expect(
    (screen.getByLabelText("解锁助记词的钱包密码") as HTMLInputElement).value,
  ).toBe("");
});
test("mnemonic recovery clears phrase and passwords and uses selected legacy format", async () => {
  const restore = vi.fn(async () => ({}));
  window.superfastDesktop = {
    wallets: async () => [],
    restoreMnemonicWallet: restore,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  render(<Wallets />);
  fireEvent.change(screen.getByLabelText("恢复类型"), {
    target: { value: "superfast-raw-seed-words-v1" },
  });
  fireEvent.change(screen.getByLabelText("助记词", { selector: "textarea" }), {
    target: { value: words },
  });
  fireEvent.change(screen.getByLabelText("设置恢复钱包密码"), {
    target: { value: "restored-test-password" },
  });
  fireEvent.change(screen.getByLabelText("确认恢复钱包密码"), {
    target: { value: "restored-test-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "从助记词恢复" }));
  await waitFor(() =>
    expect(restore).toHaveBeenCalledWith({
      name: "恢复的钱包",
      password: "restored-test-password",
      mnemonic: words,
      recoveryKind: "superfast-raw-seed-words-v1",
    }),
  );
  expect(
    (
      screen.getByLabelText("助记词", {
        selector: "textarea",
      }) as HTMLTextAreaElement
    ).value,
  ).toBe("");
  expect(
    (screen.getByLabelText("设置恢复钱包密码") as HTMLInputElement).value,
  ).toBe("");
});
