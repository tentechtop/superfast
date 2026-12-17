export declare const useSearchTestnetToken: ({ address, q, chainId, withBalance, enabled, }: {
    address?: string | undefined;
    q?: string | undefined;
    chainId?: number | undefined;
    withBalance: boolean;
    enabled?: boolean | undefined;
}) => {
    testnetTokenList: import("@rabby-wallet/rabby-api/dist/types").TokenItem[];
    loading: boolean;
};
