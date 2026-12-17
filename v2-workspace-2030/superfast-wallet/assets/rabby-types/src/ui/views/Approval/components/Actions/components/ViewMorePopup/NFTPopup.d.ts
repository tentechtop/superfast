import React from 'react';
import { Chain } from 'background/service/openapi';
import { NFTItem } from '@rabby-wallet/rabby-api/dist/types';
interface NFTData {
    nft: NFTItem;
    chain: Chain;
}
export interface Props {
    data: NFTData;
}
export interface NFTPopupProps extends Props {
    type: 'nft';
}
export declare const NFTPopup: React.FC<Props>;
export {};
