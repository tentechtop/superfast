import { ApprovalSpenderItemToBeRevoked } from '@/utils-isomorphic/approve';
import { AssetApprovalSpender } from '@/utils/approval';
import BigNumber from 'bignumber.js';
import React from 'react';
import { FailedCode } from '@/ui/utils/sendTransaction';
export { FailedCode } from '@/ui/utils/sendTransaction';
export declare const FailReason: {
    GasNotEnough: string;
    GasTooHigh: string;
    SubmitTxFailed: string;
    DefaultFailed: string;
    SimulationFailed: string;
};
export type AssetApprovalSpenderWithStatus = AssetApprovalSpender & {
    $status?: {
        status: 'pending';
        isGasAccount?: boolean;
    } | {
        status: 'fail';
        failedCode: FailedCode;
        failedReason?: string;
        gasCost?: {
            gasCostUsd: BigNumber;
        };
    } | {
        status: 'success';
        txHash: string;
        gasCost: {
            gasCostUsd: BigNumber;
            gasCostAmount: BigNumber;
            nativeTokenSymbol: string;
        };
    };
};
export declare const useBatchRevokeTask: () => {
    list: AssetApprovalSpenderWithStatus[];
    init: (dataSource: AssetApprovalSpender[], revokeList: ApprovalSpenderItemToBeRevoked[]) => void;
    start: () => void;
    continue: () => void;
    pause: () => void;
    status: "active" | "idle" | "completed" | "paused";
    txStatus: "idle" | "signed" | "sended";
    addRevokeTask: (item: AssetApprovalSpender, priority?: number, ignoreGasCheck?: any) => Promise<void>;
    totalApprovals: number;
    revokedApprovals: number;
    currentApprovalIndex: number;
    currentApprovalRef: React.MutableRefObject<AssetApprovalSpender | undefined>;
};
export type BatchRevokeTaskType = ReturnType<typeof useBatchRevokeTask>;
