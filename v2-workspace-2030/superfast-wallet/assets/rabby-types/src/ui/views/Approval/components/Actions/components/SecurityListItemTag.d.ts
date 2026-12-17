import React from 'react';
import { Result } from '@rabby-wallet/rabby-security-engine';
export interface Props {
    id: string;
    engineResult: Result;
    inSubTable?: boolean;
}
export declare const SecurityListItemTag: React.FC<Props>;
