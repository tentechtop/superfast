import React from 'react';
import { CHAINS_ENUM } from 'consts';
import './style.less';
import { SelectChainListProps } from './components/SelectChainList';
interface ChainSelectorProps {
    value: CHAINS_ENUM;
    onChange?(value: CHAINS_ENUM): void;
    readonly?: boolean;
    showModal?: boolean;
    direction?: 'top' | 'bottom';
    supportChains?: SelectChainListProps['supportChains'];
    disabledTips?: SelectChainListProps['disabledTips'];
    title?: React.ReactNode;
}
declare const ChainSelector: ({ value, onChange, readonly, showModal, supportChains, }: ChainSelectorProps) => JSX.Element;
export declare const SwapChainSelector: ({ value, onChange, readonly, showModal, disabledTips, title, }: ChainSelectorProps) => JSX.Element | null;
export default ChainSelector;
