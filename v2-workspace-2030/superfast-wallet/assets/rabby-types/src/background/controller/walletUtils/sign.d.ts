import { Tx } from 'background/service/openapi';
import BigNumber from 'bignumber.js';
export declare const getRecommendGas: ({ gas, tx, gasUsed, }: {
    gasUsed: number;
    gas: number;
    tx: Tx;
    chainId: number;
}) => Promise<{
    needRatio: boolean;
    gas: BigNumber;
    gasUsed: number;
}>;
export declare const getRecommendNonce: ({ from, chainId, }: {
    from: string;
    chainId: number;
}) => Promise<string>;
