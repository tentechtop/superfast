import React from 'react';
import { BatchRevokeTaskType } from './useBatchRevokeTask';
interface Props {
    totalApprovals: number;
    revokedApprovals: number;
    onClose: (needUpdate: boolean) => void;
    task: BatchRevokeTaskType;
}
export declare const RevokeModalHeader: React.FC<Props>;
export {};
