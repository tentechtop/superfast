import { ParsedActionData } from '@rabby-wallet/rabby-action';
import { BalanceChange as BalanceChangeType } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
interface Props {
    data: ParsedActionData | null;
    preExecSuccess?: boolean;
    balanceChange?: BalanceChangeType;
    preExecVersion?: 'v0' | 'v1' | 'v2';
}
export declare const BalanceChangeWrapper: React.FC<Props>;
export {};
