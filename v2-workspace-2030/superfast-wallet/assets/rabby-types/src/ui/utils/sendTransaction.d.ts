import { WalletControllerType } from '@/ui/utils';
import { GasLevel, Tx, TxPushType } from '@rabby-wallet/rabby-api/dist/types';
import BigNumber from 'bignumber.js';
export declare enum FailedCode {
    GasNotEnough = "GasNotEnough",
    GasTooHigh = "GasTooHigh",
    SubmitTxFailed = "SubmitTxFailed",
    SimulationFailed = "SimulationFailed",
    DefaultFailed = "DefaultFailed"
}
type ProgressStatus = 'building' | 'builded' | 'signed' | 'submitted';
/**
 * send transaction without rpcFlow
 * @param tx
 * @param chainServerId
 * @param wallet
 * @param ignoreGasCheck if ignore gas check
 * @param onProgress callback
 * @param gasLevel gas level, default is normal
 * @param lowGasDeadline low gas deadline
 * @param isGasLess is gas less
 * @param isGasAccount is gas account
 * @param gasAccount gas account { sig, account }
 * @param autoUseGasAccount when gas balance is low , auto use gas account for gasfee
 * @param onUseGasAccount use gas account callback
 */
export declare const sendTransaction: ({ tx, chainServerId, wallet, ignoreGasCheck, onProgress, gasLevel, lowGasDeadline, isGasLess, isGasAccount, gasAccount, autoUseGasAccount, waitCompleted, pushType, ignoreGasNotEnoughCheck, onUseGasAccount, ga, sig, }: {
    tx: Tx;
    chainServerId: string;
    wallet: WalletControllerType;
    ignoreGasCheck?: boolean | undefined;
    ignoreGasNotEnoughCheck?: boolean | undefined;
    onProgress?: ((status: ProgressStatus) => void) | undefined;
    onUseGasAccount?: (() => void) | undefined;
    gasLevel?: GasLevel | undefined;
    lowGasDeadline?: number | undefined;
    isGasLess?: boolean | undefined;
    isGasAccount?: boolean | undefined;
    gasAccount?: {
        sig: string | undefined;
        accountId: string | undefined;
    } | undefined;
    autoUseGasAccount?: boolean | undefined;
    waitCompleted?: boolean | undefined;
    pushType?: TxPushType | undefined;
    ga?: Record<string, any> | undefined;
    sig?: string | undefined;
}) => Promise<{
    txHash: string;
    gasCost: {
        gasCostUsd: BigNumber;
        gasCostAmount: BigNumber;
        nativeTokenSymbol: string;
        gasPrice: number;
        nativeTokenPrice: number;
    };
}>;
export {};
