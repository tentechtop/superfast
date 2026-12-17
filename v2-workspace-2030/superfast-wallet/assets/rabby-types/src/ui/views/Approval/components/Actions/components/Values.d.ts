import React, { ReactNode } from 'react';
import { Chain, TokenItem } from 'background/service/openapi';
import AddressMemo from './AddressMemo';
import AccountAlias from '../../AccountAlias';
declare const Boolean: ({ value }: {
    value: boolean;
}) => JSX.Element;
declare const TokenAmount: ({ value, hasTitle, }: {
    value: string | number;
    hasTitle?: boolean | undefined;
}) => JSX.Element;
declare const Percentage: ({ value }: {
    value: number;
}) => JSX.Element;
declare const USDValue: ({ value }: {
    value: number | string;
}) => JSX.Element;
declare const TimeSpan: ({ value, to, }: {
    value: number | null;
    to?: number | undefined;
}) => JSX.Element;
declare const TimeSpanFuture: ({ from, to, }: {
    from?: number | undefined;
    to: number;
}) => JSX.Element;
declare const AddressMark: ({ onWhitelist, onBlacklist, address, chain, isContract, onChange, }: {
    onWhitelist: boolean;
    onBlacklist: boolean;
    address: string;
    chain?: Chain | undefined;
    isContract?: boolean | undefined;
    onChange(): void;
}) => JSX.Element;
declare const Protocol: ({ value, logoSize, textStyle, }: {
    value?: {
        name: string;
        logo_url: string;
    } | null | undefined;
    logoSize?: number | undefined;
    textStyle?: React.CSSProperties | undefined;
}) => JSX.Element;
declare const TokenLabel: ({ isScam, isFake, }: {
    isScam: boolean;
    isFake: boolean;
}) => JSX.Element;
declare const Address: ({ address, chain, iconWidth, hasHover, id, }: {
    address: string;
    chain?: Chain | undefined;
    iconWidth?: string | undefined;
    hasHover?: boolean | undefined;
    id?: string | undefined;
}) => JSX.Element;
declare const AddressWithCopy: ({ address, chain, iconWidth, hasHover, id, }: {
    address: string;
    chain?: Chain | undefined;
    iconWidth?: string | undefined;
    hasHover?: boolean | undefined;
    id?: string | undefined;
}) => JSX.Element;
declare const Text: ({ children }: {
    children: ReactNode;
}) => JSX.Element;
declare const DisplayChain: ({ chainServerId }: {
    chainServerId: string;
}) => JSX.Element | null;
declare const Interacted: ({ value }: {
    value: boolean;
}) => JSX.Element;
declare const Transacted: ({ value }: {
    value: boolean;
}) => JSX.Element;
declare const TokenSymbol: ({ token, disableHover, }: {
    token: TokenItem;
    disableHover?: boolean | undefined;
}) => JSX.Element;
declare const KnownAddress: ({ address }: {
    address: string;
}) => JSX.Element | null;
export { Boolean, TokenAmount, Percentage, AddressMemo, AddressMark, USDValue, TimeSpan, TimeSpanFuture, Protocol, TokenLabel, Address, Text, DisplayChain, Interacted, Transacted, TokenSymbol, AccountAlias, KnownAddress, AddressWithCopy, };
