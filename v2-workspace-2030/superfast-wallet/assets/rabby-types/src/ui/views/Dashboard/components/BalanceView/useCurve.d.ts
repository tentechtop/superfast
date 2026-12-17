import { CurvePointCollection } from '@/background/service/preference';
type CurveList = Array<{
    timestamp: number;
    usd_value: number;
}>;
export declare const formChartData: (data: CurveList, realtimeNetWorth?: number | null, realtimeTimestamp?: number) => {
    list: {
        value: number;
        netWorth: string;
        change: string;
        isLoss: boolean;
        changePercent: string;
        timestamp: number;
    }[];
    netWorth: string;
    change: string;
    startUsdValue: number;
    changePercent: string;
    isLoss: boolean;
    isEmptyAssets: boolean;
};
export type CurveChartData = ReturnType<typeof formChartData>;
export declare const useCurve: (address: string | undefined, options: {
    nonce: number;
    realtimeNetWorth: number | null;
    initData?: CurvePointCollection;
}) => {
    curveData: {
        timestamp: number;
        usd_value: number;
    }[];
    curveChartData: {
        list: {
            value: number;
            netWorth: string;
            change: string;
            isLoss: boolean;
            changePercent: string;
            timestamp: number;
        }[];
        netWorth: string;
        change: string;
        startUsdValue: number;
        changePercent: string;
        isLoss: boolean;
        isEmptyAssets: boolean;
    } | undefined;
    isLoading: boolean;
    isCurveCollectionExpired: () => Promise<boolean>;
    refresh: () => Promise<void>;
};
export {};
