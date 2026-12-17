import React from 'react';
import { RevokeSummary } from '@/utils-isomorphic/approve';
interface Props {
    isLoading?: boolean;
    revokeSummary: RevokeSummary;
    onRevoke: () => any | Promise<any>;
    enableBatchRevoke?: boolean;
}
export declare const RevokeButton: React.FC<Props>;
export {};
