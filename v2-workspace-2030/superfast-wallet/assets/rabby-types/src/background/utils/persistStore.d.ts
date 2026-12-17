interface CreatePersistStoreParams<T> {
    name: string;
    template?: T;
    fromStorage?: boolean;
}
declare const createPersistStore: <T extends object>({ name, template, fromStorage, }: CreatePersistStoreParams<T>) => Promise<T>;
export default createPersistStore;
