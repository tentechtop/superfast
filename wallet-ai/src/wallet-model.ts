export type Network = {
  id: string;
  name: string;
  symbol: string;
  chainId: string;
  rpc: string;
  explorer: string;
  isCustom?: boolean;
};

export type WalletAccount = {
  id: string;
  name: string;
  address: string;
  balance: number;
  staked: number;
  rewards: number;
  unbonding: number;
  createdAt: string;
};

export type WalletTransaction = {
  id: string;
  type: 'receive' | 'send' | 'stake' | 'unstake' | 'claim';
  amount: number;
  asset: string;
  status: 'completed' | 'pending';
  address?: string;
  memo?: string;
  createdAt: string;
  networkName: string;
};

export type WalletStore = {
  wallets: WalletAccount[];
  activeWalletId: string | null;
  networks: Network[];
  activeNetworkId: string | null;
  transactions: WalletTransaction[];
  locked: boolean;
};

export type WalletAction =
  | 'wallet' | 'network' | 'scan' | 'receive' | 'send' | 'stake'
  | 'rewards' | 'asset' | 'records' | 'settings' | 'validators'
  | 'delegations' | 'unbonding' | 'security' | 'messages';

const STORAGE_KEY = 'superfast-wallet-demo-store-v1';

export const DEFAULT_NETWORKS: Network[] = [
  {
    id: 'superfast-testnet',
    name: 'Superfast 测试网',
    symbol: 'SFAST',
    chainId: 'superfast-testnet-1',
    rpc: 'https://rpc.testnet.superfast.network',
    explorer: 'https://explorer.testnet.superfast.network',
  },
  {
    id: 'superfast-mainnet',
    name: 'Superfast 主网',
    symbol: 'SFAST',
    chainId: 'superfast-1',
    rpc: 'https://rpc.superfast.network',
    explorer: 'https://explorer.superfast.network',
  },
];

export const EMPTY_WALLET_STORE: WalletStore = {
  wallets: [],
  activeWalletId: null,
  networks: DEFAULT_NETWORKS,
  activeNetworkId: null,
  transactions: [],
  locked: false,
};

function safeParse(value: string | null): WalletStore | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<WalletStore>;
    if (!Array.isArray(parsed.wallets) || !Array.isArray(parsed.networks) || !Array.isArray(parsed.transactions)) return null;
    return {
      wallets: parsed.wallets as WalletAccount[],
      activeWalletId: parsed.activeWalletId ?? null,
      networks: parsed.networks.length ? parsed.networks as Network[] : DEFAULT_NETWORKS,
      activeNetworkId: parsed.activeNetworkId ?? null,
      transactions: parsed.transactions as WalletTransaction[],
      locked: Boolean(parsed.locked),
    };
  } catch {
    return null;
  }
}

export function loadWalletStore(): WalletStore {
  if (typeof window === 'undefined') return EMPTY_WALLET_STORE;
  return safeParse(window.localStorage.getItem(STORAGE_KEY)) ?? EMPTY_WALLET_STORE;
}

export function saveWalletStore(store: WalletStore): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function digest(input: string): string {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0).toString(16).padStart(8, '0');
}

export function createDemoAddress(seed: string): string {
  const parts = Array.from({ length: 8 }, (_, index) => digest(`${seed}:${index}`));
  return `sf1${parts.join('').slice(0, 38)}`;
}

export function createWalletAccount(name: string, seed: string): WalletAccount {
  const now = new Date().toISOString();
  return {
    id: `wallet-${digest(`${seed}:${now}`)}`,
    name: name.trim() || '我的钱包',
    address: createDemoAddress(`${seed}:${now}`),
    balance: 0,
    staked: 0,
    rewards: 0,
    unbonding: 0,
    createdAt: now,
  };
}

export function formatAmount(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(value);
}

export function shortAddress(address: string): string {
  if (address.length <= 16) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

export function makeTransactionId(): string {
  return `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
