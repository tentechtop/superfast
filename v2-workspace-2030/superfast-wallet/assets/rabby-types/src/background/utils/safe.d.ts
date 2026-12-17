import Safe from '@rabby-wallet/gnosis-sdk';
export declare const createSafeService: ({ address, networkId, }: {
    address: string;
    networkId: string;
}) => Promise<Safe>;
