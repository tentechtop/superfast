import { ImKeyBridgeInterface } from './imkey-bridge-interface';
export default class ImKeyOffscreenBridge implements ImKeyBridgeInterface {
    unlock: ImKeyBridgeInterface['unlock'];
    cleanUp: ImKeyBridgeInterface['cleanUp'];
    invokeApp: ImKeyBridgeInterface['invokeApp'];
}
