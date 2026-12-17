import { CHAINS_ENUM } from '@debank/common';
import React from 'react';
interface Props {
    chain?: CHAINS_ENUM;
    setChain: (chain?: CHAINS_ENUM) => void;
    large?: boolean;
}
export declare const ChainSelectorButton: React.FC<Props>;
export {};
