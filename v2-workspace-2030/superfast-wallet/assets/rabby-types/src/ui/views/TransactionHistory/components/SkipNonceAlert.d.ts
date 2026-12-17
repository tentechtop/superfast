/// <reference types="react" />
import { TransactionGroup } from '@/background/service/transactionHistory';
export declare const SkipNonceAlert: ({ pendings, }: {
    pendings: TransactionGroup[];
}) => JSX.Element | null;
