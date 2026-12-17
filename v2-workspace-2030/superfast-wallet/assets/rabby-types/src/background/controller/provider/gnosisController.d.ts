export declare const gnosisController: {
    watchMessage: ({ address, chainId, safeMessageHash, pollingInterval, }: {
        address: string;
        chainId: number;
        safeMessageHash: string;
        pollingInterval?: number | undefined;
    }) => Promise<unknown>;
};
