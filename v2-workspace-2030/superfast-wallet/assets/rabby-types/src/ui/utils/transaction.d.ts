import { ethers } from 'ethers';
import BigNumber from 'bignumber.js';
import { ExplainTxResponse } from '@/background/service/openapi';
export declare function getTokenData(data: string): ethers.utils.TransactionDescription | undefined;
export declare function getTokenAddressParam(tokenData: ethers.utils.TransactionDescription): string;
export declare function calcTokenValue(value: string, decimals: number): BigNumber;
export declare function getCustomTxParamsData(data: string, { customPermissionAmount, decimals, }: {
    customPermissionAmount: string;
    decimals: number;
}): string;
export declare function varyTxSignType(txDetail: ExplainTxResponse | null): {
    gaCategory: "Send" | "Security";
    gaAction: "signTx" | "signDeclineTokenApproval" | "signDeclineNFTApproval" | "signDeclineTokenAndNFTApproval";
    isNFT: boolean;
    isToken: boolean;
};
/**
 * @description accept input data as hex or string, and return the formatted result
 */
export declare function formatTxInputDataOnERC20(maybeHex: string): {
    withInputData: boolean;
    currentIsHex: boolean;
    currentData: string;
    hexData: string;
    utf8Data: string;
};
export declare function formatTxExplainAbiData(abi?: ExplainTxResponse['abi'] | null): string;
