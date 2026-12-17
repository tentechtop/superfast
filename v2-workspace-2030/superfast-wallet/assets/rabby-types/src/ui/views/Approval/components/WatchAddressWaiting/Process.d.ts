/// <reference types="react" />
import { Account } from 'background/service/preference';
import { CHAINS_ENUM, WALLETCONNECT_STATUS_MAP } from 'consts';
type Valueof<T> = T[keyof T];
declare const Process: ({ status, account, error, onRetry, onCancel, onDone, chain, }: {
    chain: CHAINS_ENUM;
    result: string;
    status: Valueof<typeof WALLETCONNECT_STATUS_MAP>;
    account: Account;
    error: {
        code?: number;
        message?: string;
    } | null;
    onRetry(): void;
    onCancel(): void;
    onDone(): void;
}) => JSX.Element;
export default Process;
