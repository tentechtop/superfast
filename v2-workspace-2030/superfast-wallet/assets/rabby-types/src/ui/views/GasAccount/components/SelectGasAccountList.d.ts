import { Account } from '@/background/service/preference';
import { ReactNode } from 'react';
export declare const SelectGasAccountList: ({ onChange, value: selectedAccount, title, listFooter, listHeader, isGasAccount, }: {
    onChange?: ((account: Account) => void) | undefined;
    value?: Account | undefined;
    title?: string | undefined;
    listFooter?: ReactNode;
    listHeader?: ReactNode;
    isGasAccount?: boolean | undefined;
}) => JSX.Element;
