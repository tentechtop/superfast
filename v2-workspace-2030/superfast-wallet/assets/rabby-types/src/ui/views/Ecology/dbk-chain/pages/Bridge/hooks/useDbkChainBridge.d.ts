/// <reference types="react" />
import { DbkBridgeHistoryItem } from '@rabby-wallet/rabby-api/dist/types';
import { DbkBridgeStatus } from '../../../utils';
import { useCreateViemClient } from './useCreateViemClient';
export declare const useDbkChainBridge: ({ action, clientL1, clientL2, }: {
    action: 'deposit' | 'withdraw';
    clientL1: ReturnType<typeof useCreateViemClient>['clientL1'];
    clientL2: ReturnType<typeof useCreateViemClient>['clientL2'];
}) => {
    fromChain: import("../../../../../../../background/service/customTestnet").TestnetChain | import("@debank/common").Chain;
    targetChain: import("../../../../../../../background/service/customTestnet").TestnetChain | import("@debank/common").Chain;
    extraInfo: {
        toAddress: string | undefined;
        receiveAmount: string;
        receiveTokenSymbol: string;
        completeTime: string;
        gasFee: number | undefined;
    };
    handleSubmit: () => void;
    handleDeposit: () => Promise<void>;
    handleWithdraw: () => Promise<void>;
    payAmount: string;
    payToken: import("@rabby-wallet/rabby-api/dist/types").TokenItem | undefined;
    setPayAmount: import("react").Dispatch<import("react").SetStateAction<string>>;
    handleWithdrawStep: (item: DbkBridgeHistoryItem, status: DbkBridgeStatus) => Promise<void>;
    isDepositSubmitting: boolean;
    isWithdrawSubmitting: boolean;
    withdrawFinalizeGasFee: number | undefined;
    withdrawGasFee1: number | undefined;
    withdrawProveGasFee: number | undefined;
};
