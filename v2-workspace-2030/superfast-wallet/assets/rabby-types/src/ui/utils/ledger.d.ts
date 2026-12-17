export declare enum LedgerHDPathType {
    LedgerLive = "LedgerLive",
    Legacy = "Legacy",
    BIP44 = "BIP44"
}
export declare const LedgerHDPathTypeLabel: {
    LedgerLive: string;
    BIP44: string;
    Legacy: string;
};
export declare function useHIDDevices(): {
    isFetchingDevice: boolean;
    devices: any[];
    fetchDevices: () => void;
};
export declare const useLedgerDeviceConnected: () => boolean;
export declare function useCheckEthApp(): any;
export declare const isLedgerLockError: (message?: string) => boolean;
