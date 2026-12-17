import React from 'react';
interface IKeystoneWaitingProps {
    payload?: {
        type: string;
        cbor: string;
    };
    isDone: boolean;
    onDone: () => void;
    errorMessage?: string;
    setErrorMessage: (message: string) => void;
    handleSuccess: (scanMessage: any) => void;
    onRetry: any;
    handleCancel: () => void;
    setHiddenSwitchButton: (hidden: boolean) => void;
    [key: string]: any;
}
export declare const KeystoneWiredWaiting: React.FC<IKeystoneWaitingProps>;
export {};
