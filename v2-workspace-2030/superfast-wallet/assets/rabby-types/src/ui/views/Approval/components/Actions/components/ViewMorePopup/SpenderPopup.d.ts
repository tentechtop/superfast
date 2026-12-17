import React from 'react';
import { Chain } from 'background/service/openapi';
interface SpenderData {
    spender: string;
    chain?: Chain;
    protocol: {
        name: string;
        logo_url: string;
    } | null;
    bornAt: number | null;
    rank: number | null;
    riskExposure: number;
    isEOA: boolean;
    isDanger: boolean | null;
    isRevoke?: boolean;
    hasInteraction: boolean;
}
export interface Props {
    data: SpenderData;
}
export interface SpenderPopupProps extends Props {
    type: 'spender';
}
export declare const SpenderPopup: React.FC<Props>;
export {};
