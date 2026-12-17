/// <reference types="node" />
import { EventEmitter } from 'events';
declare const tabEvent: EventEmitter;
declare const createTab: (url: any) => Promise<number | undefined>;
declare const openIndexPage: (route?: string) => Promise<number | undefined>;
export default tabEvent;
export { createTab, openIndexPage };
