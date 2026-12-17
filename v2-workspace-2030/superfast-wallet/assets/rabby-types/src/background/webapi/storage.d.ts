declare const _default: {
    get: <T = any>(prop?: string | undefined) => Promise<T>;
    set: (prop: string, value: any) => Promise<void>;
    byteInUse: () => Promise<number>;
};
export default _default;
