import type { PairedBitBox } from 'bitbox-api';
import { BitBox02BridgeInterface } from './bitbox02-bridge-interface';
import * as HDKey from 'hdkey';
export default class BitBox02Bridge implements BitBox02BridgeInterface {
    isDeviceConnected: boolean;
    app: PairedBitBox | null;
    hdk: HDKey;
    private openPopup;
    private maybeClosePopup;
    init: (hdPath: any) => Promise<void>;
    ethSignTransaction: BitBox02BridgeInterface['ethSignTransaction'];
    ethSign1559Transaction: BitBox02BridgeInterface['ethSign1559Transaction'];
    ethSignMessage: BitBox02BridgeInterface['ethSignMessage'];
    ethSignTypedMessage: BitBox02BridgeInterface['ethSignTypedMessage'];
}
