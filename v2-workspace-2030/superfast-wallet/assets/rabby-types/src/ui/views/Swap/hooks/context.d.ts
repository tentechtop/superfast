/// <reference types="react" />
declare const QuoteVisibleProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useQuoteVisible: () => boolean, useSetQuoteVisible: () => import("react").Dispatch<import("react").SetStateAction<boolean>>;
export declare const RabbyFeeProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useRabbyFee: () => {
    visible: boolean;
    feeDexDesc?: string | undefined;
    dexName?: string | undefined;
}, useSetRabbyFee: () => import("react").Dispatch<import("react").SetStateAction<{
    visible: boolean;
    feeDexDesc?: string | undefined;
    dexName?: string | undefined;
}>>;
declare const RefreshIdProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useRefreshId: () => number, useSetRefreshId: () => import("react").Dispatch<import("react").SetStateAction<number>>;
export { RefreshIdProvider, useRefreshId, useSetRefreshId };
export { QuoteVisibleProvider, useQuoteVisible, useSetQuoteVisible };
