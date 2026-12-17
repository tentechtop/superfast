/// <reference types="react" />
declare const QRCodeCheckerDetail: ({ visible, data, okText, cancelText, onOk, onCancel, }: {
    visible: boolean;
    data: string;
    okText?: string | undefined;
    cancelText?: string | undefined;
    onOk(): void;
    onCancel(): void;
}) => JSX.Element;
export default QRCodeCheckerDetail;
