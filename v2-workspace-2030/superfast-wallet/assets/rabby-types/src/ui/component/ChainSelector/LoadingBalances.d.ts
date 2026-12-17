import React from 'react';
type LoadingProps = {
    className?: string;
    style?: React.CSSProperties;
    children?: React.ReactNode;
    loading?: boolean;
};
export declare function GlobalLoading({ className, style, children, loading, }: LoadingProps): JSX.Element | null;
export declare function LoadingBalances({ loading }: LoadingProps): JSX.Element | null;
export {};
