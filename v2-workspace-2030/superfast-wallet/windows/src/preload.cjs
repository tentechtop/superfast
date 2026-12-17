const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('superfastHost', Object.freeze({
  getStatus: () => ipcRenderer.invoke('superfast:status'),
  inspectLocalExtension: () => ipcRenderer.invoke('superfast:inspect-extension'),
  inspectNetwork: input => ipcRenderer.invoke('superfast:inspect-network', input),
  walletStatus: () => ipcRenderer.invoke('superfast:wallet:status'),
  createWallet: input => ipcRenderer.invoke('superfast:wallet:create', input),
  confirmCreate: input => ipcRenderer.invoke('superfast:wallet:confirmCreate', input),
  cancelCreate: () => ipcRenderer.invoke('superfast:wallet:cancelCreate'),
  importWallet: input => ipcRenderer.invoke('superfast:wallet:import', input),
  unlockWallet: input => ipcRenderer.invoke('superfast:wallet:unlock', input),
  lockWallet: () => ipcRenderer.invoke('superfast:wallet:lock'),
  changePassword: input => ipcRenderer.invoke('superfast:wallet:changePassword', input),
  exportBackup: input => ipcRenderer.invoke('superfast:wallet:backup', input),
  selectAccount: input => ipcRenderer.invoke('superfast:wallet:selectAccount', input),
  setWalletNetwork: input => ipcRenderer.invoke('superfast:wallet:setNetwork', input),
  prepareTransfer: input => ipcRenderer.invoke('superfast:wallet:prepareTransfer', input),
  confirmTransfer: input => ipcRenderer.invoke('superfast:wallet:confirmTransfer', input),
  cancelTransfer: () => ipcRenderer.invoke('superfast:wallet:cancelTransfer'),
  onWalletLocked: callback => {
    const listener = () => callback();
    ipcRenderer.on('superfast:wallet:locked', listener);
    return () => ipcRenderer.removeListener('superfast:wallet:locked', listener);
  },
}));

