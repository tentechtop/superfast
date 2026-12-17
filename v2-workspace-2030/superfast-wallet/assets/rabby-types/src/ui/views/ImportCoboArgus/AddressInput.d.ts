import { CHAINS_ENUM } from '@debank/common';
import React from 'react';
export interface Props {
    onChange: (value: string) => void;
    value: string;
    chainEnum: CHAINS_ENUM | string;
    error: string;
}
export declare const AddressInput: React.FC<Props>;
