declare global {
    const langLocales: Record<string, Record<'message', string>>;
}
declare const t: (name: any) => string;
declare const format: (str: any, ...args: any[]) => any;
export { t, format };
export declare const getChain: (chainId?: string) => import("../background/service/customTestnet").TestnetChain | import("@debank/common").Chain | null | undefined;
export declare const getOriginFromUrl: (url: string) => string;
/**
 *
 * @param url (exchange.pancakeswap.finance/blabla)
 * @returns (pancakeswap.finance)
 */
export declare const getMainDomain: (url: string) => string;
export declare const resemblesETHAddress: (str: string) => boolean;
export declare const getAddressScanLink: (scanLink: string, address: string) => string;
export declare const getTxScanLink: (scankLink: string, hash: string) => string;
export declare const safeJSONParse: (str: string) => any;
type AnyFunction = (...args: any[]) => any;
type ObjectWithFunctions = {
    [key: string]: any;
} | any[];
type ReplaceFunctionWithZero<T> = T extends any[] ? {
    [K in keyof T]: T[K] extends AnyFunction ? 0 : T[K] extends object ? ReplaceFunctionWithZero<T[K]> : T[K];
} : {
    [K in keyof T]: T[K] extends AnyFunction ? 0 : T[K] extends object ? ReplaceFunctionWithZero<T[K]> : T[K];
};
export declare const transformFunctionsToZero: <T extends ObjectWithFunctions>(input: T) => ReplaceFunctionWithZero<T>;
