import { BROADCAST_TO_UI_EVENTS, BROADCAST_TO_UI_EVENTS_PAYLOAD, IDisposeFunc } from '@/utils/broadcastToUI';
export declare function onBroadcastToUI<T extends BROADCAST_TO_UI_EVENTS>(event: T, listener: (payload: BROADCAST_TO_UI_EVENTS_PAYLOAD[T]) => void): IDisposeFunc;
type AllBackgroundStores = {
    contactBook: import('@/background/service/contactBook').ContactBookStore;
    preference: import('@/background/service/preference').PreferenceStore;
    whitelist: import('@/background/service/whitelist').WhitelistStore;
};
export declare function onBackgroundStoreChanged<S extends keyof AllBackgroundStores>(bgStoreName: S, listener: (payload: Omit<BROADCAST_TO_UI_EVENTS_PAYLOAD['storeChanged'], 'partials' | 'changedKeys'> & {
    bgStoreName: S;
    changedKey: keyof AllBackgroundStores[S];
    changedKeys: (keyof AllBackgroundStores[S])[];
    partials: Partial<AllBackgroundStores[S]>;
}) => void): IDisposeFunc;
export {};
