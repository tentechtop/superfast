import type { DisplayChainWithWhiteLogo } from '@/utils/chain';
export declare function useHomeBalanceViewOuterPrefetch(currentAddress?: string | null): {
    dashboardBalanceCacheInited: boolean;
};
export declare function useHomeBalanceView(currentAddress?: string | undefined): {
    currentHomeBalanceCache: {
        balance: number;
        originalCurveData: {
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
        };
        matteredChainBalances: DisplayChainWithWhiteLogo[];
        chainBalancesWithValue: DisplayChainWithWhiteLogo[];
    } | null;
    deleteHomeBalanceByAddress: (address: string) => void;
};
type ExpirationInfo = {
    balanceExpired: boolean;
    curveExpired: boolean;
};
export declare function useRefreshHomeBalanceView(options: {
    currentAddress?: string;
    refreshBalance: () => Promise<any>;
    refreshCurve: () => Promise<any>;
    isExpired: () => Promise<ExpirationInfo>;
}): {
    onRefresh: (ctx: Partial<ExpirationInfo> & {
        isManual?: boolean;
    }) => Promise<void>;
    isManualRefreshing: boolean;
};
export {};
