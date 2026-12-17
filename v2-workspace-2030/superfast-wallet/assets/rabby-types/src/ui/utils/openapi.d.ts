import type { WalletControllerType } from '@/ui/utils';
import { IExtractFromPromise } from '@/ui/utils/type';
type IOpenAPIClient = WalletControllerType['openapi'] | WalletControllerType['testnetOpenapi'];
type AllKeysOnOpenAPI = keyof IOpenAPIClient;
type AllMethodNamesOnOpenAPI = {
    [P in AllKeysOnOpenAPI]: Exclude<IOpenAPIClient[P], undefined> extends (...args: any[]) => any ? P : never;
}[AllKeysOnOpenAPI];
type ResultType<T> = {
    mainnet: T;
    testnet: T | null;
};
type IHandleResults<T, R> = (ctx: ResultType<T>) => R extends T ? T : R;
export declare function requestOpenApiMultipleNets<T extends IExtractFromPromise<ReturnType<Exclude<IOpenAPIClient[AllMethodNamesOnOpenAPI], undefined>>> | any, R = T>(request: (ctx: {
    wallet: WalletControllerType;
    /**
     * @description openapi instance for every request task
     *
     * one request to mainnet would be always sent, if `options.needTestnetResult`
     * is true, then another request to testnet would be also sent.
     *
     */
    openapi: IOpenAPIClient;
    isTestnetTask?: boolean;
}) => Promise<T> | T, options: {
    wallet: WalletControllerType;
    fallbackValues: ResultType<T>;
    needTestnetResult?: boolean;
    processResults?: IHandleResults<T, R>;
}): Promise<R extends T ? T : R>;
export declare function requestOpenApiWithChainId<T extends IExtractFromPromise<ReturnType<Exclude<IOpenAPIClient[AllMethodNamesOnOpenAPI], undefined>>>>(request: (ctx: {
    wallet: WalletControllerType;
    /**
     * @description final openapi instance, determined by options.isTestnet
     */
    openapi: IOpenAPIClient;
}) => Promise<T>, options: {
    wallet: WalletControllerType;
    isTestnet?: boolean;
}): Promise<T>;
export {};
