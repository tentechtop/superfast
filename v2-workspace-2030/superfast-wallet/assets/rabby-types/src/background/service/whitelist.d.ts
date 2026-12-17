export type WhitelistStore = {
    enabled: boolean;
    whitelists: string[];
};
declare class WhitelistService {
    store: WhitelistStore;
    init: () => Promise<void>;
    getWhitelist: () => string[];
    enableWhitelist: () => void;
    disableWhiteList: () => void;
    setWhitelist: (addresses: string[]) => void;
    removeWhitelist: (address: string) => void;
    addWhitelist: (address: string) => void;
    isWhitelistEnabled: () => boolean;
    isInWhiteList: (address: string) => boolean;
}
declare const _default: WhitelistService;
export default _default;
