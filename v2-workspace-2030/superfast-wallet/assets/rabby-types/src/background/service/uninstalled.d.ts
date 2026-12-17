export type UninstalledStore = {
    imported: boolean;
    tx?: boolean;
    wallet?: boolean;
    local?: boolean;
};
declare class Uninstalled {
    store: UninstalledStore;
    init: () => Promise<void>;
    syncStatus: () => Promise<void>;
    setImported: () => void;
    setWallet: () => void;
    setTx: () => void;
    setLocal: () => void;
    setWalletByKeyringType: (keyringType: string) => void;
    setUninstalled: () => void;
}
declare const _default: Uninstalled;
export default _default;
