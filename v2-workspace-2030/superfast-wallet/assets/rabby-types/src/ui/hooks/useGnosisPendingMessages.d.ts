import type { Options } from 'ahooks/lib/useRequest/src/types';
import { useWallet } from '../utils';
export declare const useGnosisPendingMessages: (params: {
    address?: string;
}, options?: Options<Awaited<ReturnType<ReturnType<typeof useWallet>['getGnosisAllPendingMessages']>>, any[]>) => import("ahooks/lib/useRequest/src/types").Result<{
    total: number;
    results: {
        networkId: string;
        messages: import("@safe-global/api-kit").SafeMessage[];
    }[];
} | null, any[]>;
