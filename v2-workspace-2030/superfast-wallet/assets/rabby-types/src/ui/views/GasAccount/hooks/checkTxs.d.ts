import { Tx } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
import { Account } from '@/background/service/preference';
export declare const useGasAccountTxsCheck: ({ isReady, txs, noCustomRPC, isSupportedAddr, currentAccount, }: {
    isReady: boolean;
    txs: Tx[];
    noCustomRPC: boolean;
    isSupportedAddr: boolean;
    currentAccount: Account;
}) => {
    gasAccountCost: import("@rabby-wallet/rabby-api/dist/types").GasAccountCheckResult | undefined;
    gasMethod: "gasAccount" | "native";
    setGasMethod: React.Dispatch<React.SetStateAction<"gasAccount" | "native">>;
    isGasAccountLogin: boolean;
    setIsGasAccountLogin: React.Dispatch<React.SetStateAction<boolean>>;
    gasAccountCanPay: boolean;
    canGotoUseGasAccount: boolean;
    canDepositUseGasAccount: boolean | undefined;
    gasAccountCostFn: () => Promise<import("@rabby-wallet/rabby-api/dist/types").GasAccountCheckResult | undefined>;
    gasAccountAddress: string;
    sig: string | undefined;
    isFirstGasCostLoading: boolean;
};
export declare const useLoginDepositConfirm: () => (type: 'login' | 'deposit') => void;
