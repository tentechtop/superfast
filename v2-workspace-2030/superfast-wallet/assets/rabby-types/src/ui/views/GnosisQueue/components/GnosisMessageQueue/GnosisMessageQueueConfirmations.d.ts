/// <reference types="react" />
import { SafeMessage } from '@rabby-wallet/gnosis-sdk';
interface MessageConfirmationsProps {
    confirmations: SafeMessage['confirmations'];
    threshold: number;
    owners: string[];
}
export type ConfirmationProps = {
    owner: string;
    type: string;
    hash: string;
    signature: string | null;
};
export declare const GnosisMessageQueueConfirmations: ({ confirmations, threshold, owners, }: MessageConfirmationsProps) => JSX.Element;
export {};
