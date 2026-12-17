import React from 'react';
interface Props {
    size?: 'small' | 'normal';
    isBadge?: boolean;
    address: string;
    brandName: string;
    className?: string;
    pendingConnect?: boolean;
    chainId?: number;
}
export declare const SessionSignal: React.FC<Props>;
export {};
