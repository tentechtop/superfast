import React from 'react';
import { Chain } from 'background/service/openapi';
interface NFTSpenderData {
    spender: string;
    chain: Chain;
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
    data: NFTSpenderData;
}
export interface NFTSpenderPopupProps extends Props {
    type: 'nftSpender';
}
export declare const NFTSpenderPopup: React.FC<Props>;
export {};
