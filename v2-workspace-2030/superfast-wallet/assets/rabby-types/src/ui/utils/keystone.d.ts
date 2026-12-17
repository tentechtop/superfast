export declare const hasConnectedKeystoneDevice: () => Promise<boolean>;
export declare const useKeystoneDeviceConnected: () => boolean;
export declare const useIsKeystoneUsbAvailable: (brand?: string) => boolean;
export declare const useKeystoneUSBErrorMessage: () => (error: any) => string;
export declare const useKeystoneUSBErrorCatcher: () => (error: any) => void;
