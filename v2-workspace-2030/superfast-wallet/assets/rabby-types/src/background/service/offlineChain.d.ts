interface OfflineChainsStore {
    closeTipsChains: string[];
}
declare class OfflineChainsService {
    store: OfflineChainsStore;
    init: () => Promise<void>;
    getCloseTipsChains: () => string[];
    setCloseTipsChains: (chains: string[]) => void;
}
declare const _default: OfflineChainsService;
export default _default;
