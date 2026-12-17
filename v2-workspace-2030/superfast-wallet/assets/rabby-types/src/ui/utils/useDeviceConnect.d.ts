/**
 * some devices require a connection to the device to sign transactions
 * ledger, walletConnect, gridplus, etc
 */
export declare const useDeviceConnect: () => (data: any) => Promise<boolean>;
