import { LedgerHDPathType } from '@/ui/utils/ledger';
import React from 'react';
import './index.less';
export import HDPathType = LedgerHDPathType;
export declare const HDPathTypeLabel: {
    LedgerLive: string;
    BIP44: string;
    Legacy: string;
};
interface Props {
    type: HDPathType;
    isOnChain: boolean;
    onClick?: (type: HDPathType) => void;
    selected?: boolean;
}
export declare const HDPathTypeButton: React.FC<Props>;
export {};
