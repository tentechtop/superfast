import React from 'react';
export interface Props {
    hdType: 'wired' | 'wireless' | 'qrcode' | 'privatekey' | 'walletconnect';
    status: 'SENDING' | 'WAITING' | 'RESOLVED' | 'REJECTED' | 'FAILED' | 'SUBMITTING';
    content: React.ReactNode;
    description?: React.ReactNode;
    onRetry?: () => void;
    onDone?: () => void;
    onCancel?: () => void;
    onSubmit?: () => void;
    hasMoreDescription?: boolean;
    children?: React.ReactNode;
    showAnimation?: boolean;
}
export declare const ApprovalPopupContainer: React.FC<Props>;
