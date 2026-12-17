import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  connectSnap,
  signSnap,
  clearSnapSession,
  disconnectSnap,
} from "./snap-adapter";
import type { SnapProvider } from "./snap-adapter";
import { SNAP_TARGETS } from "../shared/snap-policy.mjs";
const key = "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk";
const network = {
  chainID: "synthetic",
  chainIdentity: "CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8",
};
const intent = {
  format: "superfast.native-transfer.v1" as const,
  requestID: "request",
  ...network,
  from: key,
  to: network.chainIdentity,
  amountLamports: "1",
  feeLamports: "5000",
  recentBlockhash: network.chainIdentity,
  expiresAt: Date.now() + 60000,
};
const cleanups: (() => void)[] = [];
beforeEach(() => vi.stubGlobal("location", new URL("http://127.0.0.1:39765")));
afterEach(() => {
  clearSnapSession();
  delete window.ethereum;
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function mock(channel: "stable" | "flask" = "stable") {
  const target = SNAP_TARGETS[channel],
    listeners = new Map<string, () => void>();
  const entry = {
    id: target.id,
    version: target.version,
    enabled: true,
    blocked: false,
  };
  const request = vi.fn(
    async ({
      method,
    }: {
      method: string;
      params?: unknown;
    }): Promise<unknown> => {
      if (method === "web3_clientVersion")
        return channel === "flask"
          ? "MetaMask/v13.50.0-flask.0"
          : "MetaMask/v13.53.0";
      if (method === "wallet_requestSnaps" || method === "wallet_getSnaps")
        return { [target.id]: entry };
      if (method === "wallet_invokeSnap")
        return {
          publicKey: key,
          address: "T" + key,
          signatureHex: "ab".repeat(64),
        };
      throw new Error("Unexpected method");
    },
  );
  const provider: SnapProvider = {
    isMetaMask: true,
    request,
    on: (event, fn) => {
      listeners.set(event, fn);
    },
    removeListener: (event) => {
      listeners.delete(event);
    },
  };
  return { provider, request, entry, listeners };
}
function announce(providers: { provider: SnapProvider; rdns: string }[]) {
  const fn = () => {
    for (const p of providers)
      window.dispatchEvent(
        new CustomEvent("eip6963:announceProvider", {
          detail: { info: { rdns: p.rdns }, provider: p.provider },
        }),
      );
  };
  window.addEventListener("eip6963:requestProvider", fn);
  cleanups.push(() =>
    window.removeEventListener("eip6963:requestProvider", fn),
  );
}
test("stable npm source pins the reviewed version and keeps the EIP-6963 provider for signing", async () => {
  const mm = mock(),
    other = mock();
  window.ethereum = other.provider;
  announce([
    { provider: other.provider, rdns: "io.rabby" },
    { provider: mm.provider, rdns: "io.metamask" },
  ]);
  await expect(connectSnap(network)).resolves.toEqual({
    publicKey: key,
    address: "T" + key,
  });
  expect(mm.request).toHaveBeenCalledWith({
    method: "wallet_requestSnaps",
    params: {
      [SNAP_TARGETS.stable.id]: { version: SNAP_TARGETS.stable.version },
    },
  });
  expect(other.request).not.toHaveBeenCalled();
  await expect(signSnap(intent)).resolves.toEqual({
    signatureHex: "ab".repeat(64),
  });
  expect(mm.request).toHaveBeenCalledWith({
    method: "wallet_invokeSnap",
    params: {
      snapId: SNAP_TARGETS.stable.id,
      request: { method: "superfast_transfer", params: intent },
    },
  });
  await disconnectSnap();
  expect(mm.listeners.size).toBe(0);
});
test("unpublished/allowlist rejection stays an error without a local-source fallback", async () => {
  const mm = mock();
  window.ethereum = mm.provider;
  mm.request.mockImplementation(async ({ method }) => {
    if (method === "web3_clientVersion") return "MetaMask/v13.53.0";
    throw Object.assign(new Error("Snap is not permitted"), { code: -32603 });
  });
  await expect(connectSnap(network)).rejects.toThrow(/尚未发布\/获准安装/);
  expect(
    mm.request.mock.calls.filter(([v]) => v.method === "wallet_invokeSnap"),
  ).toHaveLength(0);
  expect(JSON.stringify(mm.request.mock.calls)).not.toContain("local:");
});
test.each([{ blocked: true }, { enabled: false }, { version: "0.1.0" }])(
  "bad installed Snap metadata prevents invocation: %o",
  async (change) => {
    const mm = mock();
    Object.assign(mm.entry, change);
    window.ethereum = mm.provider;
    await expect(connectSnap(network)).rejects.toThrow(/版本不匹配或不可用/);
    expect(
      mm.request.mock.calls.filter(([v]) => v.method === "wallet_invokeSnap"),
    ).toHaveLength(0);
  },
);
test("a provider change invalidates an already pending signature response", async () => {
  const mm = mock();
  window.ethereum = mm.provider;
  await connectSnap(network);
  let finish: (value: unknown) => void = () => {};
  mm.request.mockImplementation(async ({ method }) =>
    method === "wallet_getSnaps"
      ? { [SNAP_TARGETS.stable.id]: mm.entry }
      : new Promise((r) => {
          finish = r;
        }),
  );
  const signing = signSnap(intent);
  await vi.waitFor(() =>
    expect(mm.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: "wallet_invokeSnap" }),
    ),
  );
  mm.listeners.get("accountsChanged")?.();
  finish({ signatureHex: "ab".repeat(64) });
  await expect(signing).rejects.toThrow("连接已变化");
  await expect(signSnap(intent)).rejects.toThrow("请先连接");
});
test("wrong wallet flavor and multiple matching providers are rejected", async () => {
  const mm = mock("flask");
  window.ethereum = mm.provider;
  await expect(connectSnap(network)).rejects.toThrow(/版本类型/);
  const a = mock(),
    b = mock();
  announce([
    { provider: a.provider, rdns: "io.metamask" },
    { provider: b.provider, rdns: "io.metamask" },
  ]);
  await expect(connectSnap(network)).rejects.toThrow(/多个同类/);
});
test("user cancellation is preserved, and Flask is an explicit pinned choice", async () => {
  const mm = mock();
  window.ethereum = mm.provider;
  const error = Object.assign(new Error("User rejected"), { code: 4001 });
  mm.request.mockImplementation(async ({ method }) => {
    if (method === "web3_clientVersion") return "MetaMask/v13.53.0";
    throw error;
  });
  await expect(connectSnap(network)).rejects.toBe(error);
  const flask = mock("flask");
  window.ethereum = flask.provider;
  await connectSnap(network, "flask");
  expect(flask.request).toHaveBeenCalledWith({
    method: "wallet_requestSnaps",
    params: {
      [SNAP_TARGETS.flask.id]: { version: SNAP_TARGETS.flask.version },
    },
  });
});
test("permission revoked while confirmation is pending must not return a usable signature", async () => {
  const mm = mock();
  window.ethereum = mm.provider;
  await connectSnap(network);
  let finish: (value: unknown) => void = () => {},
    allowed = true;
  mm.request.mockImplementation(async ({ method }) =>
    method === "wallet_getSnaps"
      ? allowed
        ? { [SNAP_TARGETS.stable.id]: mm.entry }
        : {}
      : new Promise((resolve) => {
          finish = resolve;
        }),
  );
  const pending = signSnap(intent);
  await vi.waitFor(() =>
    expect(mm.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: "wallet_invokeSnap" }),
    ),
  );
  allowed = false;
  finish({ signatureHex: "ab".repeat(64) });
  await expect(pending).rejects.toThrow(/权限已撤销/);
  await expect(signSnap(intent)).rejects.toThrow(/请先连接/);
});

test("a session change during the final permission check discards the signature", async () => {
  const mm = mock();
  window.ethereum = mm.provider;
  await connectSnap(network);
  let checks = 0;
  mm.request.mockImplementation(async ({ method }) => {
    if (method === "wallet_getSnaps") {
      if (++checks === 2) mm.listeners.get("disconnect")?.();
      return { [SNAP_TARGETS.stable.id]: mm.entry };
    }
    return { signatureHex: "ab".repeat(64) };
  });
  await expect(signSnap(intent)).rejects.toThrow(/连接已变化/);
});
