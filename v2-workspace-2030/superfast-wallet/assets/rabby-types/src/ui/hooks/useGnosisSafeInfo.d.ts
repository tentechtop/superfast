import { BasicSafeInfo } from '@rabby-wallet/gnosis-sdk';
import type { Options } from 'ahooks/lib/useRequest/src/types';
export declare const useGnosisSafeInfo: (params: {
    address?: string;
    networkId?: string;
}, options?: Options<BasicSafeInfo | undefined, any[]>) => import("ahooks/lib/useRequest/src/types").Result<{
    address: string;
    version: string;
    threshold: number;
    nonce: number;
    owners: string[];
} | undefined, any[]>;
