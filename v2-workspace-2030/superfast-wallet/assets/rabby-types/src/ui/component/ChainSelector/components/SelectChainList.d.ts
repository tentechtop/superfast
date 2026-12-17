/// <reference types="react" />
import { CHAINS_ENUM } from '@debank/common';
import { Chain } from 'background/service/openapi';
import { SelectChainItemProps } from './SelectChainItem';
export type SelectChainListProps = {
    className?: string;
    data: Chain[];
    sortable?: boolean;
    stared?: boolean;
    onSort?: (data: Chain[]) => void;
    value?: CHAINS_ENUM;
    onChange?: (value: CHAINS_ENUM) => void;
    onStarChange?: (v: CHAINS_ENUM, value: boolean) => void;
    pinned: CHAINS_ENUM[];
    supportChains?: CHAINS_ENUM[];
    disabledTips?: SelectChainItemProps['disabledTips'];
    showRPCStatus?: boolean;
};
export declare const SelectChainList: (props: SelectChainListProps) => JSX.Element | null;
