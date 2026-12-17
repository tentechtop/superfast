const { contextBridge, ipcRenderer } = require("electron");
async function invoke(channel, ...args) {
  try {
    return await ipcRenderer.invoke(channel, ...args);
  } catch (error) {
    const message = String(error?.message || "操作未完成，请稍后重试。")
      .replace(/^Error invoking remote method ['"][^'"]+['"]:\s*/, "")
      .replace(/^Error:\s*/, "");
    throw new Error(message);
  }
}
contextBridge.exposeInMainWorld(
  "superfastDesktop",
  Object.freeze({
    session: () => invoke("desktop:session"),
    info: () => invoke("desktop:info"),
    runNode: () => invoke("desktop:run-node"),
    chooseLedgerDirectory: () => invoke("desktop:choose-ledger"),
    openLedger: (id) => invoke("desktop:open-ledger", id),
    wallets: () => invoke("desktop:wallets"),
    walletSnapshot: (input) => invoke("desktop:wallet-snapshot", input),
    walletReceive: (input) => invoke("desktop:wallet-receive", input),
    copyWalletReceive: (input) => invoke("desktop:copy-wallet-receive", input),
    walletQuote: (input) => invoke("desktop:wallet-quote", input),
    walletSend: (input) => invoke("desktop:wallet-send", input),
    walletCancel: (id) => invoke("desktop:wallet-cancel", id),
    walletHistory: (input) => invoke("desktop:wallet-history", input),
    rewardQuote: (input) => invoke("desktop:reward-quote", input),
    claimRewards: (input) => invoke("desktop:claim-rewards", input),
    genesisNetworks: () => invoke("desktop:genesis-networks"),
    bootstrapNetworks: () => invoke("desktop:bootstrap-networks"),
    createBootstrap: (input) => invoke("desktop:create-bootstrap", input),
    joinBootstrap: (input) => invoke("desktop:join-bootstrap", input),
    bootstrapConnection: (id, nodeID) =>
      invoke("desktop:bootstrap-connection", id, nodeID),
    registerBootstrap: (input) => invoke("desktop:register-bootstrap", input),
    controlBootstrap: (input) => invoke("desktop:control-bootstrap", input),
    resumeBootstrap: (id) => invoke("desktop:resume-bootstrap", id),
    exportBootstrap: (id) => invoke("desktop:export-bootstrap", id),
    prepareGenesis: (input) => invoke("desktop:prepare-genesis", input),
    completeGenesis: (input) => invoke("desktop:complete-genesis", input),
    controlGenesis: (id, action) =>
      invoke("desktop:control-genesis", id, action),
    exportGenesis: (id) => invoke("desktop:export-genesis", id),
    prepareMnemonicWallet: (input) =>
      invoke("desktop:prepare-mnemonic-wallet", input),
    confirmMnemonicWallet: (input) =>
      invoke("desktop:confirm-mnemonic-wallet", input),
    discardMnemonicWallet: (id) =>
      invoke("desktop:discard-mnemonic-wallet", id),
    restoreMnemonicWallet: (input) =>
      invoke("desktop:restore-mnemonic-wallet", input),
    revealWalletMnemonic: (input) =>
      invoke("desktop:reveal-wallet-mnemonic", input),
    importWallet: (password) => invoke("desktop:import-wallet", password),
    exportWallet: (id) => invoke("desktop:export-wallet", id),
    copyWalletAddress: (id, raw = false) =>
      invoke("desktop:copy-wallet-address", id, raw),
    importConfig: () => invoke("desktop:import"),
    settings: () => invoke("desktop:settings"),
    updateSettings: (value) => invoke("desktop:update-settings", value),
    openData: () => invoke("desktop:open-data"),
    checkConfig: (id) => invoke("desktop:check-config", id),
    diagnostics: () => invoke("desktop:diagnostics"),
  }),
);
