/// <reference types="react" />
import { SafeTransactionItem } from '@rabby-wallet/gnosis-sdk/dist/api';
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
export declare const GnosisTransactionQueueList: (props: {
    usefulChain: CHAINS_ENUM;
    pendingTxs?: SafeTransactionItem[];
    loading?: boolean;
}) => JSX.Element;
