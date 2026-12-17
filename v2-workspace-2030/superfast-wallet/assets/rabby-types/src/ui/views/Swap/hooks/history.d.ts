import React from 'react';
export declare const usePollSwapPendingNumber: (timer?: number) => number | undefined;
export declare const useSwapHistory: () => {
    loading: boolean;
    txList: import("ahooks/lib/useInfiniteScroll/types").Data | undefined;
    loadingMore: boolean;
    ref: React.RefObject<HTMLDivElement>;
};
