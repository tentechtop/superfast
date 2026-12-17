import { ReactNode } from 'react';
import { CHAINS_ENUM } from 'consts';
import './style.less';
interface ChainSelectorProps {
    value: CHAINS_ENUM;
    onChange(value: CHAINS_ENUM): void;
    direction?: 'top' | 'bottom';
    connection?: boolean;
    showModal?: boolean;
    className?: string;
    title?: ReactNode;
    onAfterOpen?: () => void;
    showRPCStatus?: boolean;
    modalHeight?: number;
}
declare const ChainSelector: ({ title, value, onChange, connection, showModal, className, onAfterOpen, showRPCStatus, modalHeight, }: ChainSelectorProps) => JSX.Element;
export default ChainSelector;
