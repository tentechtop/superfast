import { MetaMaskKeyring } from '@keystonehq/metamask-airgapped-keyring';
import { StoredKeyring } from '@keystonehq/base-eth-keyring';
import { Eth, default as EthLegacy } from '@keystonehq/hw-app-eth';
import { KeystoneHDPathType } from './utils';
export declare const AcquireMemeStoreData = "AcquireMemeStoreData";
export declare const MemStoreDataReady = "MemStoreDataReady";
export declare const DEFAULT_BRAND = "Keystone";
export type RequestSignPayload = {
    requestId: string;
    payload: {
        type: string;
        cbor: string;
    };
};
type PagedAccount = {
    address: string;
    balance: any;
    index: number;
};
type GetDeviceReturnType<T extends boolean> = T extends true ? EthLegacy : Eth;
interface IStoredKeyring extends StoredKeyring {
    brandsMap: Record<string, string>;
}
export default class KeystoneKeyring extends MetaMaskKeyring {
    perPage: number;
    memStoreData: RequestSignPayload | undefined;
    brandsMap: Record<string, string>;
    currentBrand: string;
    constructor();
    /**
     * Asynchronously gets the Keystone device.
     *
     * This function attempts to create an instance of `KeystoneEth` with the help of `TransportWebUSB`.
     * If the current environment does not support `WebUSB` or if it cannot find a Keystone device that supports USB signing,
     * an error is thrown.
     *
     * @async
     * @function getKeystoneDevice
     * @returns {Promise<Eth|null>} A promise that resolves to an instance of `KeystoneEth` or `null` if unable to create an instance.
     * @throws Will throw an error if the current environment does not support `WebUSB` or a Keystone device supporting USB signing could not be found.
     */
    getKeystoneDevice: <T extends boolean = false>(isLegacy?: T) => Promise<GetDeviceReturnType<T>>;
    getAddressesViaUSB(type?: KeystoneHDPathType): Promise<void>;
    exportCurrentSignRequestIdIfExist(): Promise<string | null>;
    signTransactionUrViaUSB(ur: string): Promise<import("@keystonehq/hw-app-eth").Response<string>>;
    getAccountInfo(address: string): Promise<{
        address: string;
        index: number | undefined;
        balance: null;
        hdPathType: KeystoneHDPathType | undefined;
        hdPathBasePublicKey: string;
    }>;
    getCurrentUsedHDPathType(): Promise<KeystoneHDPathType | undefined>;
    serialize(): Promise<IStoredKeyring>;
    deserialize(opts?: IStoredKeyring): void;
    getMaxAccountLimit(): Promise<number | undefined>;
    getAddresses(start: number, end: number): Promise<{
        address: string;
        balance: number | null;
        index: number;
    }[]>;
    getAccountsWithBrand(): Promise<{
        address: string;
        brandName: string;
    }[]>;
    getFirstPage(): Promise<PagedAccount[]>;
    getNextPage(): Promise<PagedAccount[]>;
    setCurrentBrand(brand: string): void;
    addAccounts(n?: number): Promise<string[]>;
    removeAccount: (address: string) => void;
    getCurrentAccounts: () => Promise<{
        address: string;
        index: number;
    }[]>;
    isReady: () => Promise<boolean>;
    getCurrentBrand: () => Promise<string>;
    checkAllowImport: (brand: string) => Promise<{
        allowed: boolean;
        brand?: undefined;
    } | {
        brand: string;
        allowed: boolean;
    }>;
}
export {};
