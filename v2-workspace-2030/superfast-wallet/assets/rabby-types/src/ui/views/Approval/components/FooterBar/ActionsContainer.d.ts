import React from 'react';
import { Account } from '@/background/service/preference';
import { Chain } from '@debank/common';
export interface Props {
    onSubmit(): void;
    onCancel(): void;
    account: Account;
    disabledProcess: boolean;
    enableTooltip?: boolean;
    tooltipContent?: React.ReactNode;
    children?: React.ReactNode;
    chain?: Chain;
    gasLess?: boolean;
    gasLessThemeColor?: string;
    isGasNotEnough?: boolean;
    isSubmitting?: boolean;
}
export declare const ActionsContainer: React.FC<Pick<Props, 'onCancel'>>;
