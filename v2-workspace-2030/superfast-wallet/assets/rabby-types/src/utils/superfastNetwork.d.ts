import type { TestnetChainBase } from '@/background/service/customTestnet';
export declare const SFAST_DECIMALS = 18;
export declare const SUPERFAST_REQUEST_TIMEOUT_MS = 10000;
export interface SuperfastNetworkInput {
    cosmosChainId: string;
    rpcUrl: string;
    restUrl: string;
    cometRpcUrl: string;
}
export declare class SuperfastNetworkError extends Error {
    readonly field?: keyof SuperfastNetworkInput | undefined;
    constructor(message: string, field?: keyof SuperfastNetworkInput | undefined);
}
/** Preserve the chain's integer base units; never pass a transaction amount through Number. */
export declare function parseSfastAmount(value: string): bigint;
export declare function formatSfastAmount(value: bigint | string): string;
export declare function getSuperfastEvmChainId(cosmosChainId: string): number;
export declare function normalizeSuperfastEndpoint(value: string, field: 'rpcUrl' | 'restUrl' | 'cometRpcUrl'): string;
interface VerifyOptions {
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
}
/** Only reads public node metadata. This does not sign or authorize any wallet action. */
export declare function verifySuperfastNetwork(input: SuperfastNetworkInput, options?: VerifyOptions): Promise<TestnetChainBase>;
export declare function assertSuperfastChain(chain: TestnetChainBase): Promise<void>;
export {};
