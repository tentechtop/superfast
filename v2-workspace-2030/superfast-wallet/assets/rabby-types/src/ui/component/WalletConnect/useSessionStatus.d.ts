/**
 * WalletConnect connect status
 * if account is not provided, it will return the status no matter which account is connected
 * if account is provided, it will return the status of the provided account
 * @param account
 * @param pendingConnect - Update status only when it is CONNECTED
 */
export declare const useSessionStatus: (account?: {
    address: string;
    brandName: string;
}, pendingConnect?: boolean, ignoreStore?: boolean) => {
    status: string | number | symbol | undefined;
    errorAccount: {
        address: string;
        brandName: string;
    } | undefined;
    currAccount: {
        address: string;
        brandName: string;
    } | undefined;
};
