type TransportContext = {
    fetch?: typeof fetch;
    XMLHttpRequest?: typeof XMLHttpRequest;
    Request?: typeof Request;
    location?: {
        href: string;
    };
    document?: {
        baseURI: string;
    };
    chrome?: {
        runtime?: {
            id?: string;
        };
    };
};
/**
 * Guard direct fetch/XHR requests in this extension's own background/UI/offscreen
 * context only. This is not a browser network firewall: image/frame loads,
 * WebSocket, other realms and native XHR redirects are outside its scope.
 * HTTP(S) fetch redirects fail explicitly rather than crossing the domain guard.
 */
export declare function installSuperfastTransport(context?: TransportContext): boolean;
export {};
