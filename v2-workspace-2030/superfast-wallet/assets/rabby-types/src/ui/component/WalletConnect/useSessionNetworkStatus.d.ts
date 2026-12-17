export type NetworkStatus = 'FAST' | 'LOW' | 'LOWER';
export declare const useSessionNetworkStatus: (account?: {
    address: string;
    brandName: string;
}, pendingConnect?: boolean) => {
    status: NetworkStatus;
    delay: number;
};
