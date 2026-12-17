import { Tabs } from 'webextension-polyfill';
import { WalletController, WalletControllerType } from './index';
export declare const getCurrentTab: () => Promise<Tabs.Tab>;
export declare const getCurrentConnectSite: (wallet: WalletController | WalletControllerType) => Promise<import("../../background/service/permission").ConnectedSite | null | undefined>;
export declare const openInTab: (url?: string, needClose?: boolean) => Promise<Tabs.Tab>;
export declare const getCurrentWindow: () => Promise<number | undefined>;
export declare const openInternalPageInTab: (path: string, useWebapi?: boolean, needClose?: boolean) => void;
export declare const openExternalWebsiteInTab: (url?: string, needClose?: boolean) => Promise<unknown>;
