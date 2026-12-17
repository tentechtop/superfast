type CacheState = Map<string, {
    timeoutId: number;
    result: any;
    expireTime: number;
}>;
declare class RpcCache {
    state: CacheState;
    latestBlockNumber: Record<string, string>;
    start(): void;
    loadBlockNumber(): Promise<void>;
    getLatestBlockNumber(chainId: string): string;
    set(address: string, data: {
        method: string;
        chainId: string;
        params: any;
        result: any;
    }, expireTime?: number): void;
    has(address: string, data: {
        method: string;
        params: any;
        chainId: string;
    }): boolean;
    get(address: string, data: {
        method: string;
        params: any;
        chainId: string;
    }): any;
    updateExpire(address: string, data: {
        method: string;
        params: any;
        chainId: string;
    }, expireTime?: number): void;
    canCache(data: {
        method: string;
        params: any;
    }): boolean;
    private getIfExist;
}
declare const _default: RpcCache;
export default _default;
