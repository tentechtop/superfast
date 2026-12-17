import LRU from 'lru-cache';
import { CHAINS_ENUM } from 'consts';
import { BasicDappInfo } from './openapi';
export interface ConnectedSite {
    origin: string;
    icon: string;
    name: string;
    chain: CHAINS_ENUM;
    e?: number;
    isSigned: boolean;
    isTop: boolean;
    order?: number;
    isConnected: boolean;
    /**
     * @deprecated
     */
    preferMetamask?: boolean;
    isFavorite?: boolean;
    info?: BasicDappInfo;
    /**
     * eip6963 rdns
     */
    rdns?: string;
    isMetamaskMode?: boolean;
}
export type PermissionStore = {
    dumpCache: ReadonlyArray<LRU.Entry<string, ConnectedSite>>;
};
declare class PermissionService {
    store: PermissionStore;
    lruCache: LRU<string, ConnectedSite> | undefined;
    init: () => Promise<void>;
    sync: () => void;
    getWithoutUpdate: (key: string) => ConnectedSite | undefined;
    private _getSite;
    getSite: (origin: string | number) => ConnectedSite | undefined;
    setSite: (site: ConnectedSite) => void;
    /**
     * @deprecated
     *
     * @param origin
     * @param name
     * @param icon
     * @param defaultChain
     * @param isSigned
     * @returns
     */
    addConnectedSite: (origin: string, name: string, icon: string, defaultChain: CHAINS_ENUM, isSigned?: boolean) => void;
    addConnectedSiteV2: ({ origin, name, icon, defaultChain, isSigned, }: {
        origin: string;
        name: string;
        icon: string;
        defaultChain: CHAINS_ENUM;
        isSigned?: boolean | undefined;
    }) => void;
    touchConnectedSite: (origin: any) => void;
    updateConnectSite: (origin: string, value: Partial<ConnectedSite>, partialUpdate?: boolean) => void;
    hasPermission: (origin: any) => boolean | undefined;
    setRecentConnectedSites: (sites: ConnectedSite[]) => void;
    getRecentConnectedSites: () => ConnectedSite[];
    getConnectedSites: () => ConnectedSite[];
    getSites: () => ConnectedSite[];
    getPreferMetamaskSites: () => ConnectedSite[];
    getMetamaskModeSites: () => ConnectedSite[];
    getConnectedSite: (key: string) => ConnectedSite | undefined;
    topConnectedSite: (origin: string, order?: number) => void;
    favoriteWebsite: (origin: string, order?: number) => void;
    unFavoriteWebsite: (origin: string) => void;
    unpinConnectedSite: (origin: string) => void;
    removeConnectedSite: (origin: string) => void;
    getSitesByDefaultChain: (chain: CHAINS_ENUM) => ConnectedSite[];
    isInternalOrigin: (origin: string) => boolean;
}
declare const _default: PermissionService;
export default _default;
