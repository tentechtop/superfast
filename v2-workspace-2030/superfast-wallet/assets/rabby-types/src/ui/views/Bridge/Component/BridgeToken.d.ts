/// <reference types="react" />
import { CHAINS_ENUM } from '@debank/common';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { DrawerProps } from 'antd';
export declare const BridgeToken: ({ type, token, chain, excludeChains, onChangeToken, onChangeChain, value, onInputChange, valueLoading, fromChainId, fromTokenId, noQuote, inSufficient, handleSetGasPrice, getContainer, }: {
    type?: "to" | "from" | undefined;
    token?: TokenItem | undefined;
    chain?: CHAINS_ENUM | undefined;
    excludeChains?: CHAINS_ENUM[] | undefined;
    onChangeToken: (token: TokenItem) => void;
    onChangeChain: (chain: CHAINS_ENUM) => void;
    value?: string | number | undefined;
    onInputChange?: ((v: string) => void) | undefined;
    inSufficient?: boolean | undefined;
    handleSetGasPrice?: ((gasPrice?: number) => void) | undefined;
    valueLoading?: boolean | undefined;
    fromChainId?: string | undefined;
    fromTokenId?: string | undefined;
    noQuote?: boolean | undefined;
    getContainer?: DrawerProps['getContainer'];
}) => JSX.Element;
