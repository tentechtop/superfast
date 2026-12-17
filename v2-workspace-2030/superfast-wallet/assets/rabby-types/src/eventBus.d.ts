type Listener = (params?: any) => void;
declare class EventBus {
    events: Record<string, Listener[]>;
    emit: (type: string, params?: any) => void;
    once: (type: string, fn: Listener) => void;
    addEventListener: (type: string, fn: Listener) => void;
    removeEventListener: (type: string, fn: Listener) => void;
    removeAllEventListeners: (type: string) => void;
}
declare const _default: EventBus;
export default _default;
