interface MetamaskModeServiceStore {
    sites: string[];
}
declare class MetamaskModeService {
    timer: ReturnType<typeof setInterval> | null;
    store: MetamaskModeServiceStore;
    localSites: string[];
    init: () => Promise<void>;
    syncMetamaskModeList: () => Promise<void>;
    resetTimer: () => void;
    defineMetamaskMode: () => void;
    handleInject: (tabId: number) => void;
    registerEvent: () => void;
}
export declare const metamaskModeService: MetamaskModeService;
export {};
