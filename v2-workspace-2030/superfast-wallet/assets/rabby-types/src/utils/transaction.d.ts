import BigNumber from 'bignumber.js';
import { ExplainTxResponse, GasLevel, Tx, TxPushType } from 'background/service/openapi';
import type { WalletControllerType } from '@/ui/utils';
import { Chain } from '@debank/common';
import { Account } from 'background/service/preference';
export interface ApprovalRes extends Tx {
    type?: string;
    address?: string;
    uiRequestComponent?: string;
    isSend?: boolean;
    isSpeedUp?: boolean;
    isCancel?: boolean;
    isSwap?: boolean;
    isGnosis?: boolean;
    account?: Account;
    extra?: Record<string, any>;
    traceId?: string;
    $ctx?: any;
    signingTxId?: string;
    pushType?: TxPushType;
    lowGasDeadline?: number;
    reqId?: string;
    isGasLess?: boolean;
    isGasAccount?: boolean;
    logId?: string;
    authorizationList?: (Uint8Array | string)[];
    sig?: string;
}
export declare const validateGasPriceRange: (tx: Tx) => boolean;
export declare const convert1559ToLegacy: (tx: any) => {
    chainId: any;
    from: any;
    to: any;
    value: any;
    data: any;
    gas: any;
    gasPrice: any;
    nonce: any;
};
export declare const convertLegacyTo1559: (tx: Tx) => {
    chainId: number;
    from: string;
    to: string;
    value: string;
    data: string;
    gas: string | undefined;
    maxFeePerGas: string | undefined;
    maxPriorityFeePerGas: string | undefined;
    nonce: string;
};
export declare const is1559Tx: (tx: Tx) => boolean;
export declare const is7702Tx: (tx: ApprovalRes) => boolean;
export declare function getKRCategoryByType(type?: string): any;
export declare const calcMaxPriorityFee: (gasList: GasLevel[], target: GasLevel, chainId: number, useMaxFee: boolean) => number;
export declare function makeTransactionId(fromAddr: string, nonce: number | string, chainEnum: string): string;
export declare function calcGasLimit({ chain, tx, gas, selectedGas, nativeTokenBalance, explainTx, needRatio, wallet, }: {
    chain: Chain;
    tx: Tx;
    gas: BigNumber;
    selectedGas: GasLevel | null;
    nativeTokenBalance: string;
    explainTx: ExplainTxResponse;
    needRatio: boolean;
    wallet: WalletControllerType;
}): Promise<{
    gasLimit: string;
    recommendGasLimitRatio: any;
}>;
export declare const getNativeTokenBalance: ({ wallet, address, chainId, }: {
    wallet: WalletControllerType;
    address: string;
    chainId: number;
}) => Promise<string>;
export declare const getPendingTxs: ({ recommendNonce, wallet, address, }: {
    recommendNonce: string;
    wallet: WalletControllerType;
    address: string;
}) => Promise<{
    from: string;
    to: string;
    chainId: number;
    data: string;
    nonce: string;
    value: string;
    gasPrice: string;
    gas: string;
}[]>;
export declare const explainGas: ({ gasUsed, gasPrice, chainId, nativeTokenPrice, tx, wallet, gasLimit, }: {
    gasUsed: number | string;
    gasPrice: number | string;
    chainId: number;
    nativeTokenPrice: number;
    tx: Tx;
    wallet: WalletControllerType;
    gasLimit: string | undefined;
}) => Promise<{
    gasCostUsd: BigNumber;
    gasCostAmount: BigNumber;
    maxGasCostAmount: BigNumber;
}>;
export declare const checkGasAndNonce: ({ recommendGasLimitRatio, recommendGasLimit, recommendNonce, tx, gasLimit, nonce, isCancel, gasExplainResponse, isSpeedUp, isGnosisAccount, nativeTokenBalance, }: {
    recommendGasLimitRatio: number;
    nativeTokenBalance: string;
    recommendGasLimit: number | string | BigNumber;
    recommendNonce: number | string | BigNumber;
    tx: Tx;
    gasLimit: number | string | BigNumber;
    nonce: number | string | BigNumber;
    gasExplainResponse: {
        isExplainingGas?: boolean;
        gasCostUsd: BigNumber;
        gasCostAmount: BigNumber;
        maxGasCostAmount: BigNumber;
    };
    isCancel: boolean;
    isSpeedUp: boolean;
    isGnosisAccount: boolean;
}) => {
    code: number;
    msg: string;
    level?: "warn" | "danger" | "forbidden" | undefined;
}[];
