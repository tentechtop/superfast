/// <reference types="react" />
interface Props {
    visible?: boolean;
    onClose?: () => void;
    onSubmit?: () => void;
    gasFees: {
        withdrawFinalizeGasFee?: number;
        withdrawGasFee1?: number;
        withdrawProveGasFee?: number;
    };
}
export declare const WithdrawConfirmPopup: ({ visible, onClose, onSubmit, gasFees, }: Props) => JSX.Element;
export {};
