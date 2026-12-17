import React from 'react';
export interface Props {
    icon: string;
    grayIcon?: boolean;
    signal?: 'CONNECTED' | 'DISCONNECTED';
    customSignal?: React.ReactNode;
    tip?: React.ReactNode;
    children?: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
}
export declare const CommonAccount: React.FC<Props>;
