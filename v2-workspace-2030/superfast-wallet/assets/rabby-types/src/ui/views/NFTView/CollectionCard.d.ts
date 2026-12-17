import React from 'react';
import { NFTItem, CollectionList } from '@rabby-wallet/rabby-api/dist/types';
export interface Props {
    collection: CollectionList;
    className?: string;
    onClickNFT?: (nft: NFTItem, name: string) => void;
    onStar?: () => void;
    isStarred?: boolean;
}
export declare const CollectionCard: React.FC<Props>;
