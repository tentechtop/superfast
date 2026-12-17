import { SafeTransactionDataPartial } from '@safe-global/types-kit';
export declare const validateETHSign: (signature: string, txHash: string, owner: string) => boolean;
export declare const validateEOASign: (signature: string, owner: string, tx: SafeTransactionDataPartial, version: string, safeAddress: string, networkId: number) => boolean;
export declare const crossCompareOwners: (owners1: string[], owners2: string[]) => string[];
type AdjustVOverload = {
    (signingMethod: 'eth_signTypedData', signature: string): string;
    (signingMethod: 'eth_sign', signature: string, safeTxHash: string, sender: string): string;
};
export declare const adjustV: AdjustVOverload;
export {};
