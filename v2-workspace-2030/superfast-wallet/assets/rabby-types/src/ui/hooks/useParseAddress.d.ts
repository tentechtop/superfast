import { Chain } from '@debank/common';
import { AddressType } from '../utils/address';
export declare function useCheckAddressType(addr?: string, chain?: Pick<Chain, 'serverId' | 'enum'> | null): {
    addressType: AddressType;
};
export declare function useParseContractAddress(input?: {
    contractAddress?: string;
    userAddress?: string | null;
    chain: Chain | null;
    inputDataHex?: string | null;
} | null, opts?: {
    isTestnet?: boolean;
}): {
    explain: import("@rabby-wallet/rabby-api/dist/types").ExplainTxResponse | null | undefined;
    isLoadingExplain: boolean;
    loadingExplainError: Error | undefined;
    contractCallPlainText: string;
};
