import React from 'react';
interface FieldCheckboxProps {
    leftIcon?: React.ReactNode;
    rightSlot?: React.ReactNode;
    children: React.ReactNode;
    disable?: React.ReactNode | boolean;
    checked?: boolean;
    defaultChecked?: boolean;
    onChange?(checked: boolean): void;
    showCheckbox?: boolean;
    className?: string;
    checkboxSize?: number;
}
declare const FieldCheckbox: ({ leftIcon, rightSlot, children, disable, checked, onChange, defaultChecked, showCheckbox, className, checkboxSize, }: FieldCheckboxProps) => JSX.Element;
export default FieldCheckbox;
