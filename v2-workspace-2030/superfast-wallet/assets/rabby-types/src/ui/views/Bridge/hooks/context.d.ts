/// <reference types="react" />
declare const SettingVisibleProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useSettingVisible: () => boolean, useSetSettingVisible: () => import("react").Dispatch<import("react").SetStateAction<boolean>>;
declare const QuoteVisibleProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useQuoteVisible: () => boolean, useSetQuoteVisible: () => import("react").Dispatch<import("react").SetStateAction<boolean>>;
declare const RefreshIdProvider: ({ children }: {
    children?: import("react").ReactNode;
}) => JSX.Element, useRefreshId: () => number, useSetRefreshId: () => import("react").Dispatch<import("react").SetStateAction<number>>;
export { SettingVisibleProvider, useSettingVisible, useSetSettingVisible };
export { RefreshIdProvider, useRefreshId, useSetRefreshId };
export { QuoteVisibleProvider, useQuoteVisible, useSetQuoteVisible };
