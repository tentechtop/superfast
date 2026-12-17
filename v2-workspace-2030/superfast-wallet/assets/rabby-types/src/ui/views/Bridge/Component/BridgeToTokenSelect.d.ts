import React from 'react';
import { DrawerProps } from 'antd';
import { TokenItem } from 'background/service/openapi';
import { CHAINS_ENUM } from '@/constant';
export interface TokenSelectProps {
    type: 'from' | 'to';
    fromChainId?: string;
    fromTokenId?: string;
    token?: TokenItem;
    onChange?(amount: string): void;
    onTokenChange(token: TokenItem): void;
    chainId?: string;
    excludeTokens?: TokenItem['id'][];
    placeholder?: string;
    hideChainIcon?: boolean;
    value?: string;
    loading?: boolean;
    tokenRender?: (({ token, openTokenModal, }: {
        token?: TokenItem;
        openTokenModal: () => void;
    }) => React.ReactNode) | React.ReactNode;
    drawerHeight?: string | number;
    getContainer?: DrawerProps['getContainer'];
}
declare const BridgeToTokenSelect: ({ fromChainId, fromTokenId, type, token, onChange, onTokenChange, chainId, excludeTokens, placeholder, hideChainIcon, value, loading, tokenRender, drawerHeight, getContainer, }: TokenSelectProps) => JSX.Element;
export interface TokenSelectorProps {
    visible: boolean;
    list: TokenItem[];
    isLoading?: boolean;
    onConfirm(item: TokenItem): void;
    onCancel(): void;
    placeholder?: string;
    chainId?: string;
    disabledTips?: string;
    supportChains?: CHAINS_ENUM[] | undefined;
    itemRender?: (token: TokenItem, supportChains?: CHAINS_ENUM[]) => React.ReactNode;
    onSearch: (q: string) => void;
    height?: number | string;
    getContainer?: DrawerProps['getContainer'];
}
export default BridgeToTokenSelect;
