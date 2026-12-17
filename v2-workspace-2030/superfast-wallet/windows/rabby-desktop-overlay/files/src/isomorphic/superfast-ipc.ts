export type TrustedExtensionKind = 'shell' | 'wallet';

const outerChannels = new Set([
  '__outer_rpc:mainwindow:is-dapp-view',
  '__outer_rpc:check-if-requestable',
  '__outer_rpc:app:prompt-open',
  '__outer_rpc:app:request-tab-mutex',
]);
const walletBackgroundChannels = new Set([
  'rabbyx-initialized',
  'rabbyx-rpc-respond',
  '__internal_rpc:rabbyx:on-session-broadcast',
]);

// Pure policy: no scheme-wide trust and no prefix-wide public RPC bypass.
export function allowSuperfastIPC(input: {
  channel: string;
  url: string;
  mainFrame: boolean;
  dapp: boolean;
  extensionKind?: TrustedExtensionKind;
  background: boolean;
}) {
  if (!input.mainFrame || !input.url) return false;
  let url: URL;
  try { url = new URL(input.url); } catch { return false; }
  if (outerChannels.has(input.channel)) return true;
  if (url.username || url.password || url.port) return false;
  if (input.dapp) return false;
  const local = url.protocol === 'superfast-internal:' && url.hostname === 'local';
  const extension = url.protocol === 'chrome-extension:' && /^[a-p]{32}$/.test(url.hostname)
    ? input.extensionKind : undefined;
  if (walletBackgroundChannels.has(input.channel)) {
    return extension === 'wallet' && input.background;
  }
  // General wallet-controller requests are available only to our local product UI.
  return local || !!extension;
}
