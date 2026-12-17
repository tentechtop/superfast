declare class UserGuideService {
    currentTabId: number | undefined;
    constructor();
    init: () => void;
    isStorageExisted: () => Promise<boolean>;
    openUserGuide: () => Promise<void>;
    activeUserGuide: () => Promise<void>;
    onTabRemoved: (tabId: number) => void;
    destroy: () => void;
}
/** @deprecated not enabled for desktop */
export declare const userGuideService: UserGuideService;
export {};
