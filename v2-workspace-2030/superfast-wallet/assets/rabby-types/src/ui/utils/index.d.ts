import { Account } from 'background/service/preference';
export declare const noop: () => void;
export * from './WalletContext';
export * from './WindowContext';
export * from './hooks';
export * from './webapi';
export * from './time';
export * from './number';
type UiTypeCheck = {
    isTab: boolean;
    isNotification: boolean;
    isPop: boolean;
};
export declare const getUiType: () => UiTypeCheck;
export declare const hex2Text: (hex: string) => string;
export declare const getUITypeName: () => string;
/**
 *
 * @param origin (exchange.pancakeswap.finance)
 * @returns (pancakeswap)
 */
export declare const getOriginName: (origin: string) => string;
export declare const hashCode: (str: string) => number;
export declare const isMetaMaskActive: () => Promise<boolean>;
export declare const ellipsisOverflowedText: (str: string, length?: number, removeLastComma?: boolean) => string;
/**
 * @description compare address is same, ignore case
 */
export declare const isSameAddress: (a: string, b: string) => boolean;
export declare const icons: {
    mnemonic: string;
    privatekey: string;
    watch: string;
};
export declare const getAccountIcon: (account: Account) => any;
export declare const isStringOrNumber: (data: any) => boolean;
export declare const hasConnectedLedgerDevice: () => Promise<boolean>;
export declare const hasConnectedImKeyDevice: () => Promise<boolean>;
