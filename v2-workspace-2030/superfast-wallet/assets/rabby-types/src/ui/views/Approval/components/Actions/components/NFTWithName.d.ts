import { NFTItem } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
declare const NFTWithName: ({ nft, textStyle, showTokenLabel, id, hasHover, }: {
    nft: NFTItem;
    textStyle?: React.CSSProperties | undefined;
    showTokenLabel?: boolean | undefined;
    id?: string | undefined;
    hasHover?: boolean | undefined;
}) => JSX.Element;
export default NFTWithName;
