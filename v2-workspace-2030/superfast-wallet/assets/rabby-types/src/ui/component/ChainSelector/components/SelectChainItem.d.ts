import React, { HTMLAttributes } from 'react';
import { CHAINS_ENUM, Chain } from '@debank/common';
export type SelectChainItemProps = {
    stared?: boolean;
    data: Chain;
    value?: CHAINS_ENUM;
    onStarChange?: (value: boolean) => void;
    onChange?: (value: CHAINS_ENUM) => void;
    disabled?: boolean;
    disabledTips?: string | ((ctx: {
        chain: Chain;
    }) => string);
    showRPCStatus?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, 'onChange'>;
export declare const SelectChainItem: React.ForwardRefExoticComponent<{
    stared?: boolean | undefined;
    data: Chain;
    value?: CHAINS_ENUM | undefined;
    onStarChange?: ((value: boolean) => void) | undefined;
    onChange?: ((value: CHAINS_ENUM) => void) | undefined;
    disabled?: boolean | undefined;
    disabledTips?: string | ((ctx: {
        chain: Chain;
    }) => string) | undefined;
    showRPCStatus?: boolean | undefined;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onChange"> & React.RefAttributes<HTMLDivElement>>;
