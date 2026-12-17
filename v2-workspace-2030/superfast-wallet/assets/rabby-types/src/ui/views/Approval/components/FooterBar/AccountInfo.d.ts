import { Account } from '@/background/service/preference';
import React from 'react';
import { Chain } from '@debank/common';
export interface Props {
    account: Account;
    isTestnet?: boolean;
    chain?: Chain;
}
export declare const AccountInfo: React.FC<Props>;
