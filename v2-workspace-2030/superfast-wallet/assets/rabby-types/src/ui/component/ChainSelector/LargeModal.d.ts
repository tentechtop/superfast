import { ReactNode } from 'react';
import { CHAINS_ENUM } from 'consts';
import { SelectChainListProps } from './components/SelectChainList';
interface ChainSelectorModalProps {
    visible: boolean;
    value?: CHAINS_ENUM;
    onCancel?(): void;
    onChange?(val: CHAINS_ENUM): void;
    connection?: boolean;
    title?: ReactNode;
    className?: string;
    supportChains?: SelectChainListProps['supportChains'];
    disabledTips?: SelectChainListProps['disabledTips'];
    hideTestnetTab?: boolean;
    showRPCStatus?: boolean;
    height?: number;
}
export declare const ChainSelectorLargeModal: ({ title, visible, onCancel, onChange, value, connection, className, supportChains, disabledTips, hideTestnetTab, showRPCStatus, height, }: ChainSelectorModalProps) => JSX.Element;
export {};
