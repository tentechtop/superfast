export type Store = Record<string, number>;
declare class HDKeyRingLastAddAddrTime {
    store: Store;
    init: () => Promise<void>;
    addUnixRecord: (basePublicKey: string) => void;
    getStore: () => Store;
}
declare const _default: HDKeyRingLastAddAddrTime;
export default _default;
