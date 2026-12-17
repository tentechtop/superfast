import { Result } from '@rabby-wallet/rabby-security-engine';
import React from 'react';
export interface Props {
    id: string;
    engineResult: Result;
    dangerText?: string | React.ReactNode;
    warningText?: string | React.ReactNode;
    safeText?: string | React.ReactNode;
    defaultText?: string | React.ReactNode;
    forbiddenText?: string | React.ReactNode;
    title?: string;
    noTitle?: boolean;
    tip?: string;
}
export declare const SecurityListItem: React.FC<Props>;
