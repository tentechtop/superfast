import { SafeMessage } from '@rabby-wallet/gnosis-sdk';
import type { Options } from 'ahooks/lib/useRequest/src/types';
export declare const useCheckCurrentSafeMessage: ({ chainId, safeMessageHash, threshold, }: {
    chainId?: number | undefined;
    safeMessageHash?: string | undefined;
    threshold?: number | undefined;
}, options?: Options<{
    safeMessage: SafeMessage;
    threshold: number;
    isFinished: boolean;
} | undefined, any> | undefined) => import("ahooks/lib/useRequest/src/types").Result<{
    safeMessage: SafeMessage;
    threshold: number;
    isFinished: boolean;
} | undefined, any>;
