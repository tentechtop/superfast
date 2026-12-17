import React from 'react';
interface ChainIconProps {
    chain?: string;
    className?: string;
    style?: React.CSSProperties;
}
export declare const ChainIcon: ({ chain, className, style }: ChainIconProps) => JSX.Element | null;
export declare const getChainName: (chain: string) => string | null;
export {};
