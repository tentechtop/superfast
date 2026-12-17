import { Chain } from '@debank/common';
declare class SyncChainService {
    timer: ReturnType<typeof setInterval> | null;
    syncMainnetChainList: () => Promise<Chain[] | undefined>;
    resetTimer: () => void;
    roll: () => void;
}
export declare const syncChainService: SyncChainService;
export {};
