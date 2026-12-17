import { Chain } from '@debank/common';
import React from 'react';
interface Props {
    chain: Chain;
    checked: boolean;
    onChecked?: () => void;
}
export declare const ChainItem: React.FC<Props>;
export {};
