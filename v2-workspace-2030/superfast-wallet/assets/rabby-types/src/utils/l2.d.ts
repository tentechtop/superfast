import { ethers } from 'ethers';
import { CHAINS_ENUM } from 'consts';
export declare const scrollL1FeeEstimate: (provider: ethers.providers.Web3Provider, txParams: any) => Promise<any>;
export declare const opStackL1FeeEstimate: (provider: ethers.providers.Web3Provider, txParams: any) => Promise<any>;
export declare const estimateL1Fee: ({ txParams, chain, provider, }: {
    txParams: any;
    chain: CHAINS_ENUM;
    provider: ethers.providers.Web3Provider;
}) => Promise<string>;
