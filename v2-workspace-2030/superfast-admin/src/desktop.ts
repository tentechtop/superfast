export interface DesktopSettings {
  closeToTray: boolean;
  launchAtLogin: boolean;
}
export interface DesktopInfo {
  version: string;
  platform?: string;
  arch?: string;
  installationDirectory?: string;
  dataDirectory: string;
  ledgerDirectory?: string;
  walletDirectory?: string;
  hostMemoryBytes: number;
  packaged: boolean;
  defaultNetwork?: { available: boolean; chainID?: string };
}
export interface DesktopBridge {
  walletSnapshot(input: {
    nodeID: string;
    publicKey: string;
  }): Promise<WalletSnapshot>;
  walletReceive(
    input: ReceiveInput,
  ): Promise<{ uri: string; qrDataURL: string }>;
  copyWalletReceive(input: ReceiveInput): Promise<{ copied: boolean }>;
  walletQuote(input: TransferInput): Promise<TransferQuote>;
  walletSend(input: {
    quoteID: string;
    password: string;
  }): Promise<WalletJournal>;
  walletCancel(quoteID: string): Promise<{ canceled: boolean }>;
  walletHistory(input: HistoryInput): Promise<WalletHistory>;
  rewardQuote(input: {
    nodeID: string;
    walletID: string;
    validatorAddress: string;
  }): Promise<RewardQuote>;
  claimRewards(input: {
    quoteID: string;
    password: string;
    amountLamports: string;
  }): Promise<{
    signature: string;
    finalized: boolean;
    amountLamports: string;
  }>;
  bootstrapNetworks(): Promise<BootstrapNetwork[]>;
  createBootstrap(input: {
    name: string;
    walletID: string;
  }): Promise<BootstrapNetwork>;
  joinBootstrap(input: { connection: string }): Promise<BootstrapNetwork>;
  bootstrapConnection(id: string, nodeID: string): Promise<string>;
  registerBootstrap(input: {
    id: string;
    nodeID: string;
    password: string;
  }): Promise<BootstrapNetwork>;
  controlBootstrap(input: {
    id: string;
    nodeID: string;
    action: "start" | "stop";
  }): Promise<BootstrapNetwork>;
  resumeBootstrap(id: string): Promise<BootstrapNetwork>;
  exportBootstrap(id: string): Promise<{ canceled?: boolean; saved?: boolean }>;
  prepareMnemonicWallet(input: {
    name: string;
    password: string;
    wordCount: number;
  }): Promise<MnemonicDraft>;
  confirmMnemonicWallet(input: {
    draftID: string;
    answers: string[];
  }): Promise<LocalWallet>;
  discardMnemonicWallet(id: string): Promise<{ discarded: boolean }>;
  restoreMnemonicWallet(input: {
    name: string;
    password: string;
    mnemonic: string;
    recoveryKind: RecoveryKind;
  }): Promise<LocalWallet>;
  revealWalletMnemonic(input: {
    id: string;
    password: string;
  }): Promise<MnemonicBackup>;
  genesisNetworks(): Promise<GenesisNetwork[]>;
  prepareGenesis(input: {
    name: string;
    walletID: string;
  }): Promise<GenesisNetwork>;
  completeGenesis(input: {
    id: string;
    password: string;
  }): Promise<GenesisNetwork>;
  controlGenesis(id: string, action: "start" | "stop"): Promise<GenesisNetwork>;
  exportGenesis(id: string): Promise<{ canceled?: boolean; saved?: boolean }>;
  session(): Promise<string>;
  info(): Promise<DesktopInfo>;
  runNode(): Promise<{ id?: string; chainID?: string; canceled?: boolean }>;
  chooseLedgerDirectory(): Promise<{ directory?: string; canceled?: boolean }>;
  openLedger(id?: string): Promise<string>;
  wallets(): Promise<LocalWallet[]>;
  importWallet(
    password: string,
  ): Promise<{ canceled?: boolean; wallet?: LocalWallet }>;
  exportWallet(id: string): Promise<{ canceled?: boolean; saved?: boolean }>;
  copyWalletAddress(id: string, raw?: boolean): Promise<{ copied: boolean }>;
  importConfig(): Promise<{
    canceled?: boolean;
    id?: string;
    chainID?: string;
  }>;
  settings(): Promise<DesktopSettings>;
  updateSettings(value: DesktopSettings): Promise<DesktopSettings>;
  openData(): Promise<string>;
  checkConfig(id: string): Promise<{ ok: boolean; message: string }>;
  diagnostics(): Promise<{ canceled?: boolean; saved?: boolean }>;
}

export interface RewardQuote {
  quoteID: string;
  nodeID: string;
  walletID: string;
  validatorAddress: string;
  stakerAddress: string;
  chainID: string;
  chainIdentity: string;
  availableLamports: string;
  expiresAt: number;
}
export interface BootstrapNetwork {
  id: string;
  name: string;
  state: "awaiting" | "activating" | "ready";
  walletID: string;
  stakerPublicKey: string;
  chainID: string;
  chainIdentity: string;
  directory: string;
  registered: number;
  minValidators: number;
  nodes: {
    id: string;
    name: string;
    peerID: string;
    validatorPublicKey: string;
    registered: boolean;
    running: boolean;
    rpc: string;
    dataDirectory: string;
  }[];
}
export interface GenesisNetwork {
  id: string;
  name: string;
  state: "draft" | "ready";
  chainID: string;
  chainIdentity: string;
  genesisHash: string;
  genesisStartMillis: number;
  treasuryPublicKey: string;
  directory: string;
  ownerPublicKey: string;
  running: number;
  nodeIDs: string[];
}
export interface LocalWallet {
  id: string;
  name: string;
  address: string;
  publicKey: string;
  createdAt: string;
  recoveryKind?: RecoveryKind;
}
export type RecoveryKind =
  | "bip39-slip10-ed25519"
  | "superfast-raw-seed-words-v1";
export interface MnemonicBackup {
  mnemonic: string;
  recoveryKind: RecoveryKind;
  path: string;
  address: string;
  expiresAt: number;
}
export interface MnemonicDraft extends MnemonicBackup {
  draftID: string;
  publicKey: string;
  challenge: number[];
}
declare global {
  interface Window {
    superfastDesktop?: DesktopBridge;
  }
}
export const desktop = () => window.superfastDesktop;

export interface WalletNetwork {
  chainID: string;
  chainIdentity: string;
}
export interface WalletSnapshot extends WalletNetwork {
  nodeID: string;
  publicKey: string;
  exists: boolean;
  transferable: boolean;
  balance_lamports: string;
  rent_reserve_lamports: string;
  spendable_lamports: string;
  refreshedAt: number;
}
export interface ReceiveInput extends WalletNetwork {
  nodeID: string;
  publicKey: string;
  amountLamports: string;
}
export interface TransferInput extends WalletNetwork {
  nodeID: string;
  walletID: string;
  publicKey: string;
  recipient: string;
  amountLamports: string;
}
export interface TransferIntent extends WalletNetwork {
  format: string;
  requestID: string;
  from: string;
  to: string;
  amountLamports: string;
  feeLamports: string;
  recentBlockhash: string;
  expiresAt: number;
}
export interface TransferQuote {
  quoteID: string;
  nodeID: string;
  walletID: string;
  intent: TransferIntent;
}
export interface HistoryInput extends WalletNetwork {
  nodeID: string;
  publicKey: string;
  cursor: string;
}
export interface WalletJournal {
  id: string;
  signature: string;
  intent: TransferIntent;
  state: string;
  createdAt: number;
}
export interface WalletRecord {
  signature: string;
  direction: string;
  kind: string;
  counterparty?: string;
  amount_lamports: string;
  fee_lamports: string;
  state: string;
  block_height: string;
  slot: string;
  submit_time_unix_milli: string;
}
export interface WalletHistory {
  records: WalletRecord[];
  local: WalletJournal[];
  nextCursor: string;
  hasMore: boolean;
}
