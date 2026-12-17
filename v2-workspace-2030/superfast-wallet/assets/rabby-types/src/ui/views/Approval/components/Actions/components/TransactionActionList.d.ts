import { ActionRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
import React from 'react';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { Chain } from '@debank/common';
export declare const TransactionActionList: React.FC<{
    data: ParsedTransactionActionData;
    requireData: ActionRequireData;
    engineResults: Result[];
    chain: Chain;
    raw: Record<string, string | number>;
    isTypedData?: boolean;
    onChange(tx: Record<string, any>): void;
}>;
