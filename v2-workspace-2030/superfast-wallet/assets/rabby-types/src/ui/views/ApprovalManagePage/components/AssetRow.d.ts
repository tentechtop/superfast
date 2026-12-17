import React from 'react';
import { AssetApprovalSpender } from '@/utils/approval';
export declare const AssetRow: React.FC<{
    asset: AssetApprovalSpender['$assetParent'];
    iconSize?: number;
    hideChainIcon?: boolean;
}>;
