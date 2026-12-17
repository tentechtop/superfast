/// <reference types="react" />
import { BasicSafeInfo } from '@rabby-wallet/gnosis-sdk';
import { SafeMessage } from '@rabby-wallet/gnosis-sdk';
export declare const GnosisMessageQueueItem: ({ data, networkId, safeInfo, }: {
    data: SafeMessage;
    networkId: string;
    safeInfo: BasicSafeInfo;
}) => JSX.Element;
