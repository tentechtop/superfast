/// <reference types="react" />
import { TransactionGroup } from '@/background/service/transactionHistory';
import { ExplainTxResponse } from 'background/service/openapi';
export declare const TransactionExplain: ({ isFailed, isSubmitFailed, isCancel, isWithdrawed, onOpenScan, action, }: {
    isFailed: boolean;
    isSubmitFailed: boolean;
    isCancel: boolean;
    isWithdrawed: boolean;
    explain?: ExplainTxResponse | undefined;
    action?: TransactionGroup['action'];
    onOpenScan(): void;
}) => JSX.Element;
