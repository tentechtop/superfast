export declare const useGetCurrentSafeInfo: ({ chainId }: {
    chainId?: number | undefined;
}) => import("ahooks/lib/useRequest/src/types").Result<{
    address: string;
    version: string;
    threshold: number;
    nonce: number;
    owners: string[];
} | undefined, []>;
