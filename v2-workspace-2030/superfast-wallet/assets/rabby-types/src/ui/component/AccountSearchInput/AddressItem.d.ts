import React, { MouseEventHandler, ReactNode } from 'react';
export interface AddressItemProps {
    balance: number;
    address: string;
    type: string;
    brandName: string;
    className?: string;
    extra?: ReactNode;
    alias?: string;
    onClick?: MouseEventHandler<HTMLDivElement>;
    children?: React.ReactNode;
    onConfirm?: () => void;
}
declare const AddressItem: React.MemoExoticComponent<({ balance, address, type, brandName, className, alias: aliasName, onClick, onConfirm, }: AddressItemProps) => JSX.Element>;
export default AddressItem;
