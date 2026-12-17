/// <reference types="react" />
export declare const useBridgeSlippage: () => {
    slippageChanged: boolean;
    setSlippageChanged: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    slippageState: string;
    isSlippageLow: boolean;
    isSlippageHigh: boolean;
    slippage: string;
    setSlippage: (slippage: string) => void;
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    setIsCustomSlippage: import("react").Dispatch<import("react").SetStateAction<boolean>>;
};
