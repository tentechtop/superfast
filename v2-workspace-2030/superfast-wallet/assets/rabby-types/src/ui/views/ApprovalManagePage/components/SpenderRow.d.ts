import React from 'react';
import { AssetApprovalSpender } from '@/utils/approval';
export declare const SpenderRow: React.FC<{
    spender: AssetApprovalSpender;
    hasPermit2Badge?: boolean;
    hasCopyIcon?: boolean;
    hasExternalIcon?: boolean;
    iconSize?: number;
}>;
