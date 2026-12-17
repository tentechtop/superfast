import React from 'react';
import { AssetApprovalSpenderWithStatus } from './useBatchRevokeTask';
interface Props {
    record: AssetApprovalSpenderWithStatus;
    onStillRevoke: () => void;
    isPaused: boolean;
}
export declare const StatusRow: React.FC<Props>;
export {};
