/// <reference types="react" />
export declare const getExpandListSwitch: <T extends {
    netWorth?: number | undefined;
    _usdValue?: number | undefined;
}>(list?: T[] | undefined, totalValue?: number) => {
    thresholdIndex: number;
    hasExpandSwitch: boolean;
};
export declare const useExpandList: <T extends {
    netWorth?: number | undefined;
    _usdValue?: number | undefined;
}>(list?: T[] | undefined, totalValue?: number, defaultExpand?: boolean) => {
    hasExpandSwitch: boolean;
    isExpanded: boolean;
    result: T[] | undefined;
    thresholdIndex: number;
    toggleExpand: () => void;
    turnExpand: (value: import("react").SetStateAction<boolean | undefined>) => void;
};
