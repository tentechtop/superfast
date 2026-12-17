/// <reference types="node" />
import { EventEmitter } from 'events';
declare const _default: {
    openNotification: ({ route, query, ...rest }?: {
        route?: string | undefined;
        query?: string | undefined;
    }) => Promise<number | undefined>;
    event: EventEmitter;
    remove: (winId: any) => Promise<void>;
};
export default _default;
