/// <reference types="node" />
import { EventEmitter } from 'events';
import { ObservableStore } from '@metamask/obs-store';
import HdKeyring from '@rabby-wallet/eth-hd-keyring';
import WatchKeyring from '@rabby-wallet/eth-watch-keyring';
import BitBox02Keyring from './eth-bitbox02-keyring/eth-bitbox02-keyring';
import LedgerBridgeKeyring from './eth-ledger-keyring';
import { WalletConnectKeyring } from '@rabby-wallet/eth-walletconnect-keyring';
import CoinbaseKeyring from '@rabby-wallet/eth-coinbase-keyring';
import OnekeyKeyring from './eth-onekey-keyring/eth-onekey-keyring';
import LatticeKeyring from './eth-lattice-keyring/eth-lattice-keyring';
import KeystoneKeyring from './eth-keystone-keyring';
import CoboArgusKeyring from './eth-cobo-argus-keyring';
import GnosisKeyring from './eth-gnosis-keyring';
import DisplayKeyring from './display';
import { EthImKeyKeyring } from './eth-imkey-keyring/eth-imkey-keyring';
import './patch';
export declare const KEYRING_SDK_TYPES: {
    SimpleKeyring: any;
    HdKeyring: typeof HdKeyring;
    BitBox02Keyring: typeof BitBox02Keyring;
    TrezorKeyring: any;
    LedgerBridgeKeyring: typeof LedgerBridgeKeyring;
    OnekeyKeyring: typeof OnekeyKeyring;
    WatchKeyring: typeof WatchKeyring;
    WalletConnectKeyring: typeof WalletConnectKeyring;
    GnosisKeyring: typeof GnosisKeyring;
    LatticeKeyring: typeof LatticeKeyring;
    KeystoneKeyring: typeof KeystoneKeyring;
    CoboArgusKeyring: typeof CoboArgusKeyring;
    CoinbaseKeyring: typeof CoinbaseKeyring;
    EthImKeyKeyring: typeof EthImKeyKeyring;
};
export type KeyringSerializedData<T = any> = {
    type: string;
    data: T;
};
interface MemStoreState {
    isUnlocked: boolean;
    keyringTypes: any[];
    keyrings: any[];
    preMnemonics: string;
}
export interface DisplayedKeryring {
    type: string;
    accounts: {
        address: string;
        brandName: string;
        type?: string;
        keyring?: DisplayKeyring;
        alianName?: string;
    }[];
    keyring: DisplayKeyring;
    byImport?: boolean;
    publicKey?: string;
}
export declare class KeyringService extends EventEmitter {
    keyringTypes: any[];
    store: ObservableStore<any>;
    memStore: ObservableStore<MemStoreState>;
    keyrings: any[];
    private password;
    constructor();
    loadStore(initState: any): void;
    _setupBoot(password: string): Promise<void>;
    boot(password: string): Promise<void>;
    updatePassword(oldPassword: string, newPassword: string): Promise<void>;
    isBooted(): boolean;
    hasVault(): boolean;
    /**
     * Full Update
     *
     * Emits the `update` event and @returns a Promise that resolves to
     * the current state.
     *
     * Frequently used to end asynchronous chains in this class,
     * indicating consumers can often either listen for updates,
     * or accept a state-resolving promise to consume their results.
     *
     * @returns {Object} The controller state.
     */
    fullUpdate(): MemStoreState;
    /**
     * Import Keychain using Private key
     *
     * @emits KeyringController#unlock
     * @param {string} privateKey - The privateKey to generate address
     * @returns {Promise<Object>} A Promise that resolves to the state.
     */
    importPrivateKey(privateKey: string): Promise<any>;
    generateMnemonic(): string;
    generatePreMnemonic(): Promise<string>;
    getKeyringByType(type: string): any;
    removePreMnemonics(): void;
    getPreMnemonics(): Promise<any>;
    /**
     * CreateNewVaultAndRestore Mnenoic
     *
     * Destroys any old encrypted storage,
     * creates a new HD wallet from the given seed with 1 account.
     *
     * @emits KeyringController#unlock
     * @param {string} seed - The BIP44-compliant seed phrase.
     * @returns {Promise<Object>} A Promise that resolves to the state.
     */
    createKeyringWithMnemonics(seed: string): Promise<any>;
    addKeyring(keyring: any): any;
    updateHdKeyringIndex(keyring: any): void;
    /**
     * Set Locked
     * This method deallocates all secrets, and effectively locks MetaMask.
     *
     * @emits KeyringController#lock
     * @returns {Promise<Object>} A Promise that resolves to the state.
     */
    setLocked(): Promise<MemStoreState>;
    /**
     * Submit Password
     *
     * Attempts to decrypt the current vault and load its keyrings
     * into memory.
     *
     * Temporarily also migrates any old-style vaults first, as well.
     * (Pre MetaMask 3.0.0)
     *
     * @emits KeyringController#unlock
     * @param {string} password - The keyring controller password.
     * @returns {Promise<Object>} A Promise that resolves to the state.
     */
    submitPassword(password: string): Promise<MemStoreState>;
    tryUnlock(): Promise<void>;
    /**
     * Verify Password
     *
     * Attempts to decrypt the current vault with a given password
     * to verify its validity.
     *
     * @param {string} password
     */
    verifyPassword(password: string): Promise<void>;
    /**
     * Add New Keyring
     *
     * Adds a new Keyring of the given `type` to the vault
     * and the current decrypted Keyrings array.
     *
     * All Keyring classes implement a unique `type` string,
     * and this is used to retrieve them from the keyringTypes array.
     *
     * @param {string} type - The type of keyring to add.
     * @param {Object} opts - The constructor options for the keyring.
     * @returns {Promise<Keyring>} The new keyring.
     */
    addNewKeyring(type: string, opts?: any): Promise<any>;
    /**
     * Remove Empty Keyrings
     *
     * Loops through the keyrings and removes the ones with empty accounts
     * (usually after removing the last / only account) from a keyring
     */
    removeEmptyKeyrings(): Promise<undefined>;
    /**
     * Checks for duplicate keypairs, using the first account in the given
     * array. Rejects if a duplicate is found.
     *
     * Only supports 'Simple Key Pair'.
     *
     * @param {string} type - The key pair type to check for.
     * @param {Array<string>} newAccountArray - Array of new accounts.
     * @returns {Promise<Array<string>>} The account, if no duplicate is found.
     */
    checkForDuplicate(type: string, newAccountArray: string[]): Promise<string[]>;
    /**
     * Add New Account
     *
     * Calls the `addAccounts` method on the given keyring,
     * and then saves those changes.
     *
     * @param {Keyring} selectedKeyring - The currently selected keyring.
     * @returns {Promise<Object>} A Promise that resolves to the state.
     */
    addNewAccount(selectedKeyring: any): Promise<string[]>;
    setAddressAlias(address: string, keyring: any, brandName: string): Promise<void>;
    /**
     * Export Account
     *
     * Requests the private key from the keyring controlling
     * the specified address.
     *
     * Returns a Promise that may resolve with the private key string.
     *
     * @param {string} address - The address of the account to export.
     * @returns {Promise<string>} The private key of the account.
     */
    exportAccount(address: string): Promise<string>;
    /**
     *
     * Remove Account
     *
     * Removes a specific account from a keyring
     * If the account is the last/only one then it also removes the keyring.
     *
     * @param {string} address - The address of the account to remove.
     * @returns {Promise<void>} A Promise that resolves if the operation was successful.
     */
    removeAccount(address: string, type: string, brand?: string, removeEmptyKeyrings?: boolean): Promise<any>;
    removeKeyringByPublicKey(publicKey: string): Promise<MemStoreState>;
    /**
     * Sign Ethereum Transaction
     *
     * Signs an Ethereum transaction object.
     *
     * @param {Object} ethTx - The transaction to sign.
     * @param {string} _fromAddress - The transaction 'from' address.
     * @param {Object} opts - Signing options.
     * @returns {Promise<Object>} The signed transactio object.
     */
    signTransaction(keyring: any, ethTx: any, _fromAddress: any, opts?: {}): any;
    /**
     * Sign Message
     *
     * Attempts to sign the provided message parameters.
     *
     * @param {Object} msgParams - The message parameters to sign.
     * @returns {Promise<Buffer>} The raw signature.
     */
    signMessage(msgParams: any, opts?: {}): Promise<any>;
    /**
     * Sign Personal Message
     *
     * Attempts to sign the provided message parameters.
     * Prefixes the hash before signing per the personal sign expectation.
     *
     * @param {Object} msgParams - The message parameters to sign.
     * @returns {Promise<Buffer>} The raw signature.
     */
    signPersonalMessage(keyring: any, msgParams: any, opts?: {}): any;
    /**
     * Sign Typed Data
     * (EIP712 https://github.com/ethereum/EIPs/pull/712#issuecomment-329988454)
     *
     * @param {Object} msgParams - The message parameters to sign.
     * @returns {Promise<Buffer>} The raw signature.
     */
    signTypedMessage(keyring: any, msgParams: any, opts?: {
        version: string;
    }): any;
    /**
     * Get encryption public key
     *
     * Get encryption public key for using in encrypt/decrypt process.
     *
     * @param {Object} address - The address to get the encryption public key for.
     * @returns {Promise<Buffer>} The public key.
     */
    getEncryptionPublicKey(_address: any, opts?: {}): Promise<any>;
    /**
     * Decrypt Message
     *
     * Attempts to decrypt the provided message parameters.
     *
     * @param {Object} msgParams - The decryption message parameters.
     * @returns {Promise<Buffer>} The raw decryption result.
     */
    decryptMessage(msgParams: any, opts?: {}): Promise<any>;
    /**
     * Gets the app key address for the given Ethereum address and origin.
     *
     * @param {string} _address - The Ethereum address for the app key.
     * @param {string} origin - The origin for the app key.
     * @returns {string} The app key address.
     */
    getAppKeyAddress(_address: any, origin: any): Promise<any>;
    /**
     * Exports an app key private key for the given Ethereum address and origin.
     *
     * @param {string} _address - The Ethereum address for the app key.
     * @param {string} origin - The origin for the app key.
     * @returns {string} The app key private key.
     */
    exportAppKeyForAddress(_address: any, origin: any): Promise<any>;
    /**
     * Persist All Keyrings
     *
     * Iterates the current `keyrings` array,
     * serializes each one into a serialized array,
     * encrypts that array with the provided `password`,
     * and persists that encrypted string to storage.
     *
     * @param {string} password - The keyring controller password.
     * @returns {Promise<boolean>} Resolves to true once keyrings are persisted.
     */
    persistAllKeyrings(): Promise<boolean>;
    /**
     * Unlock Keyrings
     *
     * Attempts to unlock the persisted encrypted storage,
     * initializing the persisted keyrings to RAM.
     *
     * @param {string} password - The keyring controller password.
     * @returns {Promise<Array<Keyring>>} The keyrings.
     */
    unlockKeyrings(password?: string): Promise<any[]>;
    /**
     * Restore Keyring
     *
     * Attempts to initialize a new keyring from the provided serialized payload.
     * On success, updates the memStore keyrings and returns the resulting
     * keyring instance.
     *
     * @param {Object} serialized - The serialized keyring.
     * @returns {Promise<Keyring>} The deserialized keyring.
     */
    restoreKeyring(serialized: any): Promise<any>;
    /**
     * Restore Keyring Helper
     *
     * Attempts to initialize a new keyring from the provided serialized payload.
     * On success, returns the resulting keyring instance.
     *
     * @param {Object} serialized - The serialized keyring.
     * @returns {Promise<Keyring>} The deserialized keyring.
     */
    _restoreKeyring(serialized: any): Promise<any>;
    /**
     * Get Keyring Class For Type
     *
     * Searches the current `keyringTypes` array
     * for a Keyring class whose unique `type` property
     * matches the provided `type`,
     * returning it if it exists.
     *
     * @param {string} type - The type whose class to get.
     * @returns {Keyring|undefined} The class, if it exists.
     */
    getKeyringClassForType(type: string): any;
    /**
     * Get Keyrings by Type
     *
     * Gets all keyrings of the given type.
     *
     * @param {string} type - The keyring types to retrieve.
     * @returns {Array<Keyring>} The keyrings.
     */
    getKeyringsByType(type: string): any[];
    /**
     * Get Accounts
     *
     * Returns the public addresses of all current accounts
     * managed by all currently unlocked keyrings.
     *
     * @returns {Promise<Array<string>>} The array of accounts.
     */
    getAccounts(): Promise<string[]>;
    /**
     * Get Keyring For Account
     *
     * Returns the currently initialized keyring that manages
     * the specified `address` if one exists.
     *
     * @param {string} address - An account address.
     * @returns {Promise<Keyring>} The keyring of the account, if it exists.
     */
    getKeyringForAccount(address: string, type?: string, start?: number, end?: number, includeWatchKeyring?: boolean): Promise<any>;
    /**
     * Display For Keyring
     *
     * Is used for adding the current keyrings to the state object.
     * @param {Keyring} keyring
     * @returns {Promise<Object>} A keyring display object, with type and accounts properties.
     */
    displayForKeyring(keyring: any, includeHidden?: boolean): Promise<DisplayedKeryring>;
    getAllTypedAccounts(): Promise<DisplayedKeryring[]>;
    getAllTypedVisibleAccounts(): Promise<DisplayedKeryring[]>;
    getAllVisibleAccountsArray(): Promise<{
        address: string;
        type: string;
        brandName: string;
    }[]>;
    getAllAdresses(): Promise<{
        address: string;
        type: string;
        brandName: string;
    }[]>;
    hasAddress(address: string): Promise<boolean>;
    /**
     * Clear Keyrings
     *
     * Deallocates all currently managed keyrings and accounts.
     * Used before initializing a new vault.
     */
    clearKeyrings(): Promise<void>;
    /**
     * Update Memstore Keyrings
     *
     * Updates the in-memory keyrings, without persisting.
     */
    _updateMemStoreKeyrings(): Promise<void>;
    /**
     * Unlock Keyrings
     *
     * Unlocks the keyrings.
     *
     * @emits KeyringController#unlock
     */
    setUnlocked(): void;
    isUnlocked(): boolean;
    /**
     * unencryptedKeyringData is saved in the store
     */
    savedUnencryptedKeyringData(): boolean;
    /**
     * has seed phrase or private key in the store
     */
    hasEncryptedKeyringData(): boolean;
    /**
     * has unencrypted keyring data (not seed phrase or private key) in the store
     */
    hasUnencryptedKeyringData(): boolean;
    resetPassword(password: string): Promise<void>;
    resetBooted(): Promise<void>;
    getUnencryptedKeyringTypes(): Promise<string[]>;
}
declare const _default: KeyringService;
export default _default;
