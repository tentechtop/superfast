/// <reference types="react" />
export declare const useQueryDbkBridgeHistory: () => {
    data: import("ahooks/lib/useInfiniteScroll/types").Data | undefined;
    loading: boolean;
    loadingMore: boolean;
    noMore: boolean;
    loadMore: () => void;
    loadMoreAsync: () => Promise<import("ahooks/lib/useInfiniteScroll/types").Data>;
    reload: () => void;
    reloadAsync: () => Promise<import("ahooks/lib/useInfiniteScroll/types").Data>;
    mutate: import("react").Dispatch<import("react").SetStateAction<import("ahooks/lib/useInfiniteScroll/types").Data | undefined>>;
    cancel: () => void;
};
