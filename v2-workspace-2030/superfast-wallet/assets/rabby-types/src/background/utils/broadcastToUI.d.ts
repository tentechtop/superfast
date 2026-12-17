import { BROADCAST_TO_UI_EVENTS_PAYLOAD } from '@/utils/broadcastToUI';
export declare function syncStateToUI<T extends keyof BROADCAST_TO_UI_EVENTS_PAYLOAD>(event: T, payload: BROADCAST_TO_UI_EVENTS_PAYLOAD[T]): void;
