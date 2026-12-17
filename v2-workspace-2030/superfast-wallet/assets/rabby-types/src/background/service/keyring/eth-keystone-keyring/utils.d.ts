/// <reference types="node" />
import { CryptoAccount, CryptoHDKey } from '@keystonehq/bc-ur-registry-eth';
export declare enum KeystoneHDPathType {
    LedgerLive = "LedgerLive",
    Legacy = "Legacy",
    BIP44 = "BIP44"
}
export declare const pathBase = "m";
export declare const HDPATH_PLACEHOLDER = "x";
export declare const ETH_PURPOSE = 44;
export declare const ETH_COIN_TYPE = 60;
export declare const LEDGER_LIVE_LIMIT = 10;
export type GetAddressResultType = {
    address: string;
    publicKey: string;
    mfp: string;
    chainCode?: string;
};
export declare const KEY_RING_TYPE: {
    BIP44: string;
    Legacy: string;
    LedgerLive: string;
};
export declare const keystoneAccountTypeModel: {
    keyringType: string;
    type: KeystoneHDPathType;
    hdpath: string;
}[];
export declare const createCryptoHDKeyFromResult: (result: GetAddressResultType, type?: KeystoneHDPathType, accountIndex?: number) => CryptoHDKey;
export declare const createCryptoAccountFromResults: (results: GetAddressResultType[], type: KeystoneHDPathType | undefined, mfp: Buffer) => CryptoAccount;
