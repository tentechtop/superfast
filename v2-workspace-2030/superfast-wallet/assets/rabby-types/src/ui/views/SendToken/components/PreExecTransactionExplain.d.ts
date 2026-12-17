/// <reference types="react" />
import { ExplainTxResponse } from '@rabby-wallet/rabby-api/dist/types';
export declare const PreExecTransactionExplain: ({ explain, onView, isViewLoading, className, }: {
    explain: ExplainTxResponse;
    isViewLoading: boolean;
    onView?(): void;
    className?: string | undefined;
}) => JSX.Element;
