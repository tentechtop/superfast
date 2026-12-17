/// <reference types="react" />
export declare const ConfirmModifyRpcModal: ({ visible, onCancel, onConfirm, zIndex, chainId, rpcUrl, }: {
    visible: boolean;
    onCancel(): void;
    onConfirm(): void;
    zIndex?: number | undefined;
    chainId?: number | undefined;
    rpcUrl?: string | undefined;
}) => JSX.Element;
