import React from 'react';
import { Chain } from 'background/service/openapi';
import { CollectionWithFloorPrice } from '@rabby-wallet/rabby-api/dist/types';
interface CollectionData {
    collection: CollectionWithFloorPrice;
    chain: Chain;
}
export interface Props {
    data: CollectionData;
}
export interface CollectionPopupProps extends Props {
    type: 'collection';
}
export declare const CollectionPopup: React.FC<Props>;
export {};
