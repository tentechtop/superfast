import React from 'react';
import { BatchRevokeTaskType } from './useBatchRevokeTask';
import { ApprovalSpenderItemToBeRevoked } from '@/utils-isomorphic/approve';
import { AssetApprovalSpender } from '@/utils/approval';
export interface RevokeTableProps {
    onDone: () => void;
    revokeList: ApprovalSpenderItemToBeRevoked[];
    dataSource: AssetApprovalSpender[];
    onClose: (needUpdate: boolean) => void;
    onTaskStatus: (status: BatchRevokeTaskType['status']) => void;
    accountType?: string;
}
export declare const RevokeTable: React.FC<RevokeTableProps>;
