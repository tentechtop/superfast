import React from 'react';
export declare const usePollBridgePendingNumber: (timer?: number) => number | undefined;
export declare const useBridgeHistory: () => {
    loading: boolean;
    txList: import("ahooks/lib/useInfiniteScroll/types").Data | undefined;
    loadingMore: boolean;
    ref: React.RefObject<HTMLDivElement>;
};
