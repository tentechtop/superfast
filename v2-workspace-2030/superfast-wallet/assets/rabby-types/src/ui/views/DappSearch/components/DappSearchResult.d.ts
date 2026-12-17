import React from 'react';
import { BasicDappInfo } from '@rabby-wallet/rabby-api/dist/types';
import { ConnectedSite } from '@/background/service/permission';
export declare const DappSearchResult: ({ leftSlot, rightSlot, data, loading, loadingMore, siteDict, onFavoriteChange, }: {
    leftSlot?: React.ReactNode;
    rightSlot?: React.ReactNode;
    data: BasicDappInfo[];
    loading?: boolean | undefined;
    loadingMore?: boolean | undefined;
    siteDict?: Record<string, ConnectedSite> | undefined;
    onFavoriteChange?: ((v: boolean, item: BasicDappInfo) => void) | undefined;
}) => JSX.Element;
