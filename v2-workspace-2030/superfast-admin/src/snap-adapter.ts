import type { TransferIntent, WalletNetwork } from "./desktop";
import { SNAP_ORIGIN, SNAP_TARGETS } from "../shared/snap-policy.mjs";
import { decode58 } from "../shared/native-wallet.mjs";
export interface SnapProvider {
  isMetaMask?: boolean;
  request(input: { method: string; params?: unknown }): Promise<unknown>;
  on?(event: string, listener: () => void): void;
  removeListener?(event: string, listener: () => void): void;
}
declare global {
  interface Window {
    ethereum?: SnapProvider;
  }
}
export type SnapChannel = "stable" | "flask";
type Session = {
  provider: SnapProvider;
  channel: SnapChannel;
  publicKey: string;
  network: WalletNetwork;
  clear: () => void;
};
let session: Session | undefined,
  generation = 0,
  connecting = false,
  signing = false;
const listeners = new Set<(reason?: string) => void>();
export function watchSnapSession(listener: (reason?: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function clearSnapSession(reason?: string) {
  generation++;
  const old = session;
  session = undefined;
  if (old)
    for (const event of ["accountsChanged", "chainChanged", "disconnect"])
      old.provider.removeListener?.(event, old.clear);
  for (const listener of listeners) listener(reason);
}
async function provider(channel: SnapChannel) {
  if (location.origin !== SNAP_ORIGIN)
    throw new Error(`SFAST Snap 只允许 ${SNAP_ORIGIN}`);
  const target = SNAP_TARGETS[channel];
  if (!target) throw new Error("未知 MetaMask 接入方式");
  const announced = new Map<SnapProvider, string>();
  const receive = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (
      typeof detail?.info?.rdns === "string" &&
      typeof detail?.provider?.request === "function"
    )
      announced.set(detail.provider, detail.info.rdns);
  };
  window.addEventListener("eip6963:announceProvider", receive);
  try {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    await new Promise((resolve) => setTimeout(resolve, 200));
  } finally {
    window.removeEventListener("eip6963:announceProvider", receive);
  }
  const matches = [...announced]
    .filter(([, rdns]) => rdns === target.rdns)
    .map(([p]) => p);
  const p =
    matches.length === 1
      ? matches[0]
      : announced.size === 0
        ? window.ethereum
        : undefined;
  if (matches.length > 1)
    throw new Error("检测到多个同类 MetaMask，请只启用本次测试的钱包扩展");
  if (!p?.isMetaMask)
    throw new Error(
      channel === "stable"
        ? "未检测到普通 MetaMask 稳定版"
        : "未检测到 MetaMask Flask",
    );
  const version = await p.request({ method: "web3_clientVersion" });
  if (
    typeof version !== "string" ||
    !/metamask/i.test(version) ||
    /flask/i.test(version) !== (channel === "flask")
  )
    throw new Error("MetaMask 版本类型与所选接入方式不一致");
  return p;
}
function installed(value: unknown, channel: SnapChannel) {
  const target = SNAP_TARGETS[channel],
    entry = (
      value as Record<
        string,
        { id?: string; version?: string; enabled?: boolean; blocked?: boolean }
      >
    )?.[target.id];
  if (
    !entry ||
    entry.id !== target.id ||
    entry.enabled !== true ||
    entry.blocked ||
    entry.version !== target.version
  )
    throw new Error("Snap 权限已撤销、版本不匹配或不可用，请重新连接");
}
export async function connectSnap(
  network: WalletNetwork,
  channel: SnapChannel = "stable",
): Promise<{ publicKey: string; address: string }> {
  if (connecting || signing) throw new Error("MetaMask 正在处理请求");
  clearSnapSession();
  const epoch = generation;
  connecting = true;
  try {
    const p = await provider(channel),
      target = SNAP_TARGETS[channel];
    if (epoch !== generation) throw new Error("连接已取消");
    installed(
      await p.request({
        method: "wallet_requestSnaps",
        params: { [target.id]: { version: target.version } },
      }),
      channel,
    );
    if (epoch !== generation) throw new Error("连接已取消");
    const result = (await p.request({
      method: "wallet_invokeSnap",
      params: {
        snapId: target.id,
        request: { method: "superfast_connect", params: network },
      },
    })) as { publicKey: string; address: string };
    if (epoch !== generation) throw new Error("连接已取消");
    installed(await p.request({ method: "wallet_getSnaps" }), channel);
    if (epoch !== generation) throw new Error("连接已取消");
    decode58(result?.publicKey, 32);
    if (result.address !== "T" + result.publicKey)
      throw new Error("Snap 返回的地址无效");
    const active: Session = {
      provider: p,
      channel,
      publicKey: result.publicKey,
      network: { ...network },
      clear: () => clearSnapSession(),
    };
    session = active;
    for (const event of ["accountsChanged", "chainChanged", "disconnect"])
      p.on?.(event, active.clear);
    return { publicKey: result.publicKey, address: result.address };
  } catch (error) {
    const e = error as Error & { code?: number };
    if (channel === "stable" && e.code !== 4001)
      throw new Error(
        `普通 MetaMask 接入未完成：候选 npm 包尚未发布/获准安装，或钱包请求失败。${e.message.slice(0, 800)}`,
      );
    throw error;
  } finally {
    connecting = false;
  }
}
export async function signSnap(
  intent: TransferIntent,
): Promise<{ signatureHex: string }> {
  const active = session;
  if (!active) throw new Error("请先连接 MetaMask SFAST 钱包");
  if (signing || connecting) throw new Error("MetaMask 正在处理请求");
  if (
    intent.from !== active.publicKey ||
    intent.chainID !== active.network.chainID ||
    intent.chainIdentity !== active.network.chainIdentity
  )
    throw new Error("转账账户或网络与 MetaMask 连接不一致");
  signing = true;
  const checkPermission = async () => {
    try {
      installed(
        await active.provider.request({ method: "wallet_getSnaps" }),
        active.channel,
      );
    } catch (error) {
      if (session === active)
        clearSnapSession("MetaMask 权限已撤销或状态检查失败，请重新连接");
      throw error;
    }
    if (session !== active) throw new Error("MetaMask 连接已变化");
  };
  try {
    await checkPermission();
    const result = (await active.provider.request({
      method: "wallet_invokeSnap",
      params: {
        snapId: SNAP_TARGETS[active.channel].id,
        request: { method: "superfast_transfer", params: intent },
      },
    })) as { signatureHex: string };
    if (session !== active) throw new Error("MetaMask 连接已变化");
    // Site permissions can change without a provider event while the user is
    // reviewing the confirmation. Discard the signature if access was revoked.
    await checkPermission();
    if (
      typeof result?.signatureHex !== "string" ||
      !/^[a-f0-9]{128}$/.test(result.signatureHex)
    )
      throw new Error("Snap 签名响应无效");
    return { signatureHex: result.signatureHex };
  } finally {
    signing = false;
  }
}
export async function disconnectSnap() {
  const active = session;
  clearSnapSession();
  if (!active) return;
  await active.provider.request({
    method: "wallet_invokeSnap",
    params: {
      snapId: SNAP_TARGETS[active.channel].id,
      request: { method: "superfast_disconnect" },
    },
  });
}
