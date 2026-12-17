/// <reference types="react" />
export type RequestSignPayload = {
    requestId: string;
    payload: {
        type: string;
        cbor: string;
    };
};
declare const QRHardWareWaiting: ({ params }: {
    params: any;
}) => JSX.Element;
export default QRHardWareWaiting;
