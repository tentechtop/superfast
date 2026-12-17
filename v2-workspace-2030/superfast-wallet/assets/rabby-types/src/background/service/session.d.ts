import PortMessage from '@/utils/message/portMessage';
export interface SessionProp {
    origin: string;
    icon: string;
    name: string;
}
export declare class Session {
    origin: string;
    icon: string;
    name: string;
    pms: PortMessage[];
    pushMessage(event: any, data: any): void;
    constructor(data?: SessionProp | null);
    setPortMessage(pm: PortMessage): void;
    setProp({ origin, icon, name }: SessionProp): void;
}
declare const _default: {
    getSessionMap: () => Map<string, Session | null>;
    getSession: (key: string) => Session | null | undefined;
    getOrCreateSession: (id: number, origin: string) => Session | null | undefined;
    deleteSession: (key: string) => void;
    deleteSessionsByTabId: (tabId: number) => void;
    broadcastEvent: (ev: any, data?: any, origin?: string | undefined, ignorePermission?: boolean | undefined) => void;
    broadcastToDesktopOnly: (ev: string, data?: any, origin?: string | undefined) => void;
};
export default _default;
