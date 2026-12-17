import React, { MouseEventHandler } from 'react';
interface CopyProps {
    className?: string;
    data: string;
    icon?: string;
    style?: React.CSSProperties;
    variant?: 'address';
    onClick?: MouseEventHandler;
}
declare const Copy: ({ data, className, style, icon, variant, onClick, }: CopyProps) => JSX.Element;
export default Copy;
