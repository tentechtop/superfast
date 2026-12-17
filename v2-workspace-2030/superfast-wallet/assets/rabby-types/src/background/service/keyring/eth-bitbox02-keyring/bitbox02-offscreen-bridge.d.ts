import { BitBox02BridgeInterface } from './bitbox02-bridge-interface';
import * as HDKey from 'hdkey';
export default class BitBox02OffscreenBridge implements BitBox02BridgeInterface {
    isDeviceConnected: boolean;
    hdk: HDKey;
    private openPopup;
    private maybeClosePopup;
    init: BitBox02BridgeInterface['init'];
    ethSign1559Transaction: BitBox02BridgeInterface['ethSign1559Transaction'];
    ethSignMessage: BitBox02BridgeInterface['ethSignMessage'];
    ethSignTransaction: BitBox02BridgeInterface['ethSignTransaction'];
    ethSignTypedMessage: BitBox02BridgeInterface['ethSignTypedMessage'];
}
