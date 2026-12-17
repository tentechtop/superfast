export { default as createPersistStore } from './persistStore';
declare const retrieveValuePath: (obj: any) => {};
export declare const underline2Camelcase: (str: string) => string;
export { retrieveValuePath };
export { default as PromiseFlow } from './promiseFlow';
export declare function normalizeAddress(input: number | string): string;
export declare const setPageStateCacheWhenPopupClose: (data: any) => void;
export declare const hasWalletConnectPageStateCache: () => boolean;
export declare const isSameAddress: (a: string, b: string) => boolean;
export declare const setPopupIcon: (type: 'default' | 'rabby' | 'metamask' | 'locked') => Promise<void>;
export declare const withTimeout: <T>(promise: Promise<T>, timeout: number) => Promise<T>;
declare global {
    function __rb_is(): boolean;
}
