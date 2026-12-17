import { DrawerProps } from 'antd';
import { ReactNode } from 'react';
import { CHAINS_ENUM } from 'consts';
import { SelectChainListProps } from './components/SelectChainList';
interface ChainSelectorModalProps {
    visible: boolean;
    value?: CHAINS_ENUM;
    onCancel(): void;
    onChange(val: CHAINS_ENUM): void;
    connection?: boolean;
    title?: ReactNode;
    className?: string;
    supportChains?: SelectChainListProps['supportChains'];
    disabledTips?: SelectChainListProps['disabledTips'];
    hideTestnetTab?: boolean;
    hideMainnetTab?: boolean;
    showRPCStatus?: boolean;
    height?: number;
    zIndex?: number;
    excludeChains?: CHAINS_ENUM[];
    showClosableIcon?: boolean;
    getContainer?: DrawerProps['getContainer'];
}
declare const ChainSelectorModal: ({ title, visible, onCancel, onChange, value, connection, className, supportChains, disabledTips, hideTestnetTab, hideMainnetTab, showRPCStatus, height, zIndex, excludeChains, showClosableIcon, getContainer, }: ChainSelectorModalProps) => JSX.Element;
export default ChainSelectorModal;
