import React, { MouseEventHandler } from 'react';
interface Props {
    children?: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    disabled?: boolean;
    loading?: boolean;
    rounded?: boolean;
}
export declare const SonicButton: ({ children, className, style, onClick, disabled, loading, rounded, }: Props) => JSX.Element;
export {};
