import { OneKeyBridgeInterface } from './onekey-bridge-interface';
export default class OneKeyOffscreenBridge implements OneKeyBridgeInterface {
    init: OneKeyBridgeInterface['init'];
    searchDevices: OneKeyBridgeInterface['searchDevices'];
    evmGetPublicKey: OneKeyBridgeInterface['evmGetPublicKey'];
    evmSignMessage: OneKeyBridgeInterface['evmSignMessage'];
    evmSignTransaction: OneKeyBridgeInterface['evmSignTransaction'];
    evmSignTypedData: OneKeyBridgeInterface['evmSignTypedData'];
    getPassphraseState: OneKeyBridgeInterface['getPassphraseState'];
}
