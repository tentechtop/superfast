/// <reference types="react" />
import { SafeMessage } from '@rabby-wallet/gnosis-sdk';
import { CHAINS_ENUM } from 'consts';
export type ConfirmationProps = {
    owner: string;
    type: string;
    hash: string;
    signature: string | null;
};
/**
 * @description chain is expected always useful
 * @param props
 * @returns
 */
export declare const GnosisMessageQueueList: (props: {
    usefulChain: CHAINS_ENUM;
    pendingTxs?: SafeMessage[];
    loading?: boolean;
}) => JSX.Element;
