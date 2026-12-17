export declare const useSwapSettings: () => {
    setSelectedChain: ((payload: import("@debank/common").CHAINS_ENUM) => Promise<void>) & {
        isEffect: true;
    };
    prevChain: import("@debank/common").CHAINS_ENUM | null | undefined;
    dispatch: import("../../../models").RabbyDispatch;
};
