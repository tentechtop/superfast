import { WalletControllerType } from '@/ui/utils';
export declare enum FailedCode {
    SubmitTxFailed = "SubmitTxFailed",
    DefaultFailed = "DefaultFailed"
}
type ProgressStatus = 'building' | 'builded' | 'signed' | 'submitted';
/**
 * send personal message without rpcFlow
 * @param data
 * @param wallet
 * @param onProgress callback
 */
export declare const sendPersonalMessage: ({ data, wallet, onProgress, ga, }: {
    data: string[];
    wallet: WalletControllerType;
    onProgress?: ((status: ProgressStatus) => void) | undefined;
    ga?: Record<string, any> | undefined;
}) => Promise<{
    txHash: string;
}>;
export {};
