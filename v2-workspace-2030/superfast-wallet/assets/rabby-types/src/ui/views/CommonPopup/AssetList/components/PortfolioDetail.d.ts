import React from 'react';
import { NftCollection, PortfolioItemNft, PortfolioItemToken } from '@rabby-wallet/rabby-api/dist/types';
export declare const TokenList: ({ name, tokens, nfts, fraction, }: {
    name: string;
    tokens?: PortfolioItemToken[] | undefined;
    nfts?: PortfolioItemNft[] | undefined;
    fraction?: {
        collection: NftCollection;
        value: number;
        shareToken: PortfolioItemToken;
    } | undefined;
}) => JSX.Element | null;
type SupplementType = {
    label: string;
    content: React.ReactNode;
};
type SupplementsProps = {
    data?: Array<SupplementType | undefined | false>;
};
export declare const Supplements: ({ data }: SupplementsProps) => JSX.Element | null;
export declare const polyNfts: (nfts: PortfolioItemNft[]) => {
    amount: number;
    id: string;
    contract_id: string;
    inner_id: string;
    name: string;
    content_url: string;
    thumbnail_url: string;
    collection: NftCollection;
}[];
export declare const getCollectionDisplayName: (c?: NftCollection) => string;
export {};
