import React, { MouseEventHandler } from 'react';
interface Props {
    children?: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    disabled?: boolean;
    loading?: boolean;
    size?: 'small' | 'medium';
}
export declare const DbkButton: ({ children, className, style, onClick, disabled, loading, size, }: Props) => JSX.Element;
export {};
