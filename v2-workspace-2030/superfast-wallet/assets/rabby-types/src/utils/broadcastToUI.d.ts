import { DisplayedKeryring } from '@/background/service/keyring';
/**
 * @description event would be broadcasted to ALL connected wallet
 *
 * notice never send sensitive data in this event
 **/
export declare const enum BROADCAST_TO_UI_EVENTS {
    storeChanged = "storeChanged",
    accountAliasNameChanged = "accountAliasNameChanged",
    accountsChanged = "accountsChanged"
}
export type BROADCAST_TO_UI_EVENTS_PAYLOAD = {
    [BROADCAST_TO_UI_EVENTS.accountAliasNameChanged]: {
        address: string;
        name: string;
    };
    [BROADCAST_TO_UI_EVENTS.accountsChanged]: DisplayedKeryring['accounts'][number];
    [BROADCAST_TO_UI_EVENTS.storeChanged]: {
        bgStoreName: string;
        changedKey: string;
        changedKeys: string[];
        partials: Record<string, any>;
    };
};
export type IDisposeFunc = () => any;
export declare function runBroadcastDispose<T extends IDisposeFunc>(dispose: T | T[]): void;
