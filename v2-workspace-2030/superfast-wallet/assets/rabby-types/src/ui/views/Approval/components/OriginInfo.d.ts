import { Chain } from '@debank/common';
import React from 'react';
import { Result } from '@rabby-wallet/rabby-security-engine';
interface Props {
    chain?: Chain;
    origin?: string;
    originLogo?: string;
    engineResults?: Result[];
}
export declare const OriginInfo: React.FC<Props>;
export {};
