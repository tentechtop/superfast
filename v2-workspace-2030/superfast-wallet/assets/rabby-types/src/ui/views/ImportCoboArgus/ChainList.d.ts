import { CHAINS_ENUM } from '@/constant';
import React from 'react';
interface Props {
    onChecked: (chain: CHAINS_ENUM | string) => void;
    checked?: CHAINS_ENUM | string;
}
export declare const ChainList: React.FC<Props>;
export {};
