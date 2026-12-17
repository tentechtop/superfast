import BroadcastChannelMessage from './message/broadcastChannelMessage';
import PortMessage from './message/portMessage';
export declare const Message: {
    BroadcastChannelMessage: typeof BroadcastChannelMessage;
    PortMessage: typeof PortMessage;
};
/**
 * Sends a message to the dapp(s) content script to signal it can connect to Rabby background as
 * the backend is not active. It is required to re-connect dapps after service worker re-activates.
 * For non-dapp pages, the message will be sent and ignored.
 */
export declare const sendReadyMessageToTabs: () => Promise<void>;
