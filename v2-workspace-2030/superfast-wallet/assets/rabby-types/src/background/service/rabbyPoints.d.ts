export type RabbyPointsStore = {
    signatures: Record<string, string>;
    redirect2Points: boolean;
};
declare class RabbyPoints {
    store: RabbyPointsStore;
    init: () => Promise<void>;
    setRedirect2Points: (redirect2Points: boolean) => void;
    setSignature: (addr: string, signature: string) => void;
    getSignature: (addr: string) => string;
    clearSignatureByAddr: (addr: string) => void;
    clearSignature: () => void;
}
declare const _default: RabbyPoints;
export default _default;
