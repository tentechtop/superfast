import { ethers } from 'ethers';
export declare class CoboSafeAccount {
    provider: ethers.providers.Web3Provider;
    contract: ethers.Contract;
    address: string;
    constructor(coboSafeAddress: string, provider: ethers.providers.Web3Provider);
    getAddress(): Promise<string>;
    getAllDelegates(): Promise<string[]>;
    safe(): Promise<string>;
    execTransactionWithHint(to: any, data: string | undefined, value: number | undefined, flag: number | undefined, useHint: boolean | undefined, extra: string | undefined, delegate: null | undefined, chainId: any): Promise<ethers.PopulatedTransaction>;
    execRawTransaction(tx: any, delegate: null | undefined, chainId: any, flag?: number, useHint?: boolean, extra?: string): Promise<ethers.PopulatedTransaction>;
    checkIsModuleEnabled({ safeAddress, coboSafeAddress, }: {
        safeAddress: string;
        coboSafeAddress: string;
    }): Promise<boolean>;
}
