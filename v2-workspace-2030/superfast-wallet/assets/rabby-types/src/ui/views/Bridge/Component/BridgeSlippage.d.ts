import React from 'react';
export declare const SWAP_SLIPPAGE: string[];
interface BridgeSlippageProps {
    value: string;
    displaySlippage: string;
    onChange: (n: string) => void;
    recommendValue?: number;
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: (boolean: boolean) => void;
    setIsCustomSlippage: (boolean: boolean) => void;
    type: 'swap' | 'bridge';
    isWrapToken?: boolean;
}
export declare const BridgeSlippage: React.MemoExoticComponent<(props: BridgeSlippageProps) => JSX.Element>;
export {};
