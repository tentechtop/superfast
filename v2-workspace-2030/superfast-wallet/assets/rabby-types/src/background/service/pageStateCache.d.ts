export interface CacheState {
    path: string;
    params?: Record<string, string>;
    states: Record<string, any>;
    search?: string;
}
interface CacheStore {
    cache: CacheState | null;
    hasCache: boolean;
}
declare class PageStateCacheService {
    store: CacheStore | null;
    init: () => Promise<void>;
    has: () => boolean | null;
    get: () => CacheState | null;
    set: (cache: CacheState) => Promise<void>;
    clear: () => void;
    syncData: () => Promise<void>;
}
declare const _default: PageStateCacheService;
export default _default;
