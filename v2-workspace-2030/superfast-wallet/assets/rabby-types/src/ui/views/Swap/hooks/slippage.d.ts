/// <reference types="react" />
export declare const useSwapSlippage: () => {
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: (bool: boolean) => void;
    setIsCustomSlippage: (bool: boolean) => void;
    slippageChanged: boolean;
    setSlippageChanged: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    slippageState: string;
    isSlippageLow: boolean;
    isSlippageHigh: boolean;
    slippage: string;
    setSlippage: (slippage: string) => void;
};
export declare const getSwapAutoSlippageValue: (isStableCoin: boolean) => "1" | "0.1";
