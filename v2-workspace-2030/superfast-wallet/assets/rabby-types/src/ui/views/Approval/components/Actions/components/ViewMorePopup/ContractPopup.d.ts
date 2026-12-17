import React from 'react';
import { Chain } from 'background/service/openapi';
interface ContractData {
    address: string;
    chain: Chain;
    protocol: {
        name: string;
        logo_url: string;
    } | null;
    bornAt: number | null;
    rank: number | null;
    title?: string;
    hasInteraction: boolean;
}
export interface Props {
    data: ContractData;
}
export interface ContractPopupProps extends Props {
    type: 'contract';
}
export declare const ContractPopup: React.FC<Props>;
export {};
