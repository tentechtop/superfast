/// <reference types="react" />
import { SafeMessage } from '@rabby-wallet/gnosis-sdk';
export declare const GnosisMessageExplain: ({ onView, data, isViewLoading, }: {
    data: SafeMessage;
    onView(): void;
    isViewLoading?: boolean | undefined;
}) => JSX.Element;
