import React from 'react';
import { DrawerProps } from 'antd';
import { TokenItem } from 'background/service/openapi';
import './style.less';
import { CHAINS_ENUM, Chain } from '@debank/common';
export declare const isSwapTokenType: (s: string) => boolean;
export interface SearchCallbackCtx {
    chainServerId: Chain['serverId'] | null;
    chainItem: Chain | null | undefined;
}
export interface TokenSelectorProps {
    visible: boolean;
    list: TokenItem[];
    isLoading?: boolean;
    onConfirm(item: TokenItem): void;
    onCancel(): void;
    onSearch(ctx: SearchCallbackCtx & {
        keyword: string;
    }): any;
    onRemoveChainFilter?(ctx: SearchCallbackCtx): any;
    type?: 'default' | 'swapFrom' | 'swapTo' | 'bridgeFrom';
    placeholder?: string;
    chainId: string;
    disabledTips?: React.ReactNode;
    supportChains?: CHAINS_ENUM[] | undefined;
    drawerHeight?: number | string;
    excludeTokens?: TokenItem['id'][];
    getContainer?: DrawerProps['getContainer'];
}
declare const TokenSelector: ({ visible, list, onConfirm, onCancel, onSearch, onRemoveChainFilter, isLoading, type, placeholder, chainId: chainServerId, disabledTips, supportChains, drawerHeight, excludeTokens, getContainer, }: TokenSelectorProps) => JSX.Element;
export default TokenSelector;
