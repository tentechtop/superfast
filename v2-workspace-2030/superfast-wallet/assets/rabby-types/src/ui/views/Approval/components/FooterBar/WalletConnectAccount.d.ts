import { Account } from '@/background/service/preference';
import { Chain } from '@debank/common';
import React from 'react';
export interface Props {
    account: Account;
    chain?: Chain;
}
export declare const WalletConnectAccount: React.FC<Props>;
