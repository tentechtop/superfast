import React, { ComponentProps } from 'react';
import { DrawerProps } from 'antd';
import { TokenItem } from 'background/service/openapi';
import TokenSelector from '../TokenSelector';
import { CHAINS_ENUM } from '@/constant';
interface CommonProps {
    token?: TokenItem;
    onChange?(amount: string): void;
    onTokenChange(token: TokenItem): void;
    useSwapTokenList?: boolean;
    excludeTokens?: TokenItem['id'][];
    placeholder?: string;
    hideChainIcon?: boolean;
    value?: string;
    loading?: boolean;
    tokenRender?: (({ token, openTokenModal, }: {
        token?: TokenItem;
        openTokenModal: () => void;
    }) => React.ReactNode) | React.ReactNode;
    disabledTips?: React.ReactNode;
    drawerHeight?: string | number;
    supportChains?: CHAINS_ENUM[];
    getContainer?: DrawerProps['getContainer'];
}
interface BridgeFromProps extends CommonProps {
    type: 'bridgeFrom';
    chainId?: string;
}
interface OtherProps extends CommonProps {
    type: Exclude<ComponentProps<typeof TokenSelector>['type'], 'bridgeFrom'>;
    chainId: string;
}
type TokenSelectProps = BridgeFromProps | OtherProps;
declare const TokenSelect: React.ForwardRefExoticComponent<TokenSelectProps & React.RefAttributes<{
    openTokenModal: React.Dispatch<React.SetStateAction<boolean>>;
}>>;
export default TokenSelect;
