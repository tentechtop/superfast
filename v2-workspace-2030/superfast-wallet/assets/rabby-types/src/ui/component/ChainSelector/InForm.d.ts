import React, { InsHTMLAttributes } from 'react';
import { CHAINS_ENUM } from '@debank/common';
import { SelectChainListProps } from '@/ui/component/ChainSelector/components/SelectChainList';
import { DrawerProps } from 'antd';
export declare const ChainRender: ({ chain, readonly, className, arrowDownComponent, bridge, swap, ...other }: {
    chain?: CHAINS_ENUM | undefined;
    readonly: boolean;
    arrowDownComponent?: React.ReactNode;
    bridge?: boolean | undefined;
    swap?: boolean | undefined;
} & React.InsHTMLAttributes<HTMLDivElement>) => JSX.Element;
interface ChainSelectorProps {
    value?: CHAINS_ENUM;
    onChange?(value: CHAINS_ENUM): void;
    readonly?: boolean;
    showModal?: boolean;
    direction?: 'top' | 'bottom';
    supportChains?: SelectChainListProps['supportChains'];
    disabledTips?: SelectChainListProps['disabledTips'];
    title?: React.ReactNode;
    chainRenderClassName?: string;
    arrowDownComponent?: React.ReactNode;
    bridge?: boolean;
    hideTestnetTab?: boolean;
    excludeChains?: CHAINS_ENUM[];
    drawerHeight?: number;
    showClosableIcon?: boolean;
    swap?: boolean;
    getContainer?: DrawerProps['getContainer'];
}
export default function ChainSelectorInForm({ value, onChange, readonly, showModal, disabledTips, title, supportChains, chainRenderClassName, arrowDownComponent, bridge, hideTestnetTab, excludeChains, drawerHeight, showClosableIcon, swap, getContainer, }: ChainSelectorProps): JSX.Element;
export {};
