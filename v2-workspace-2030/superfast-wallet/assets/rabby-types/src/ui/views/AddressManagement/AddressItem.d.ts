import React, { MouseEventHandler, ReactNode } from 'react';
export interface AddressItemProps {
    balance: number;
    address: string;
    type: string;
    brandName: string;
    className?: string;
    extra?: ReactNode;
    alias?: string;
    onClick: MouseEventHandler<HTMLDivElement>;
    onSwitchCurrentAccount?: () => void;
    enableSwitch?: boolean;
    isCurrentAccount?: boolean;
    isUpdatingBalance?: boolean;
    children?: React.ReactNode;
    onDelete?: () => void;
}
declare const AddressItem: React.MemoExoticComponent<({ balance, address, type, brandName, className, onClick, onSwitchCurrentAccount, alias: aliasName, extra, enableSwitch, isCurrentAccount, isUpdatingBalance, children, onDelete, }: AddressItemProps) => JSX.Element>;
export default AddressItem;
