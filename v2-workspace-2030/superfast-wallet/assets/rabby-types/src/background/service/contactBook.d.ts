export interface ContactBookItem {
    name: string;
    address: string;
    isAlias: boolean;
    isContact: boolean;
}
export interface UIContactBookItem {
    name: string;
    address: string;
}
export type ContactBookStore = Record<string, ContactBookItem | undefined>;
declare class ContactBook {
    store: ContactBookStore;
    cache: ContactBookStore;
    init: () => Promise<void>;
    getContactByAddress: (address: string) => {
        address: string;
        name: string;
        isAlias: boolean;
        isContact: boolean;
    } | undefined;
    listContacts: () => ContactBookItem[];
    listAlias: () => {
        address: string | undefined;
        name?: string | undefined;
        isAlias?: boolean | undefined;
        isContact?: boolean | undefined;
    }[];
    updateAlias: (data: {
        address: string;
        name: string;
    }) => void;
    addAlias: (data: {
        address: string;
        name: string;
    }) => void;
    removeAlias: (address: string) => void;
    getContactsByMap: () => ContactBookStore;
    getCacheAlias: (address: string) => ContactBookItem | undefined;
    updateCacheAlias: (data: {
        address: string;
        name: string;
    }) => void;
    removeCacheAlias: (address: string) => void;
}
declare const _default: ContactBook;
export default _default;
