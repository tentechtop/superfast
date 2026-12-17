/// <reference types="node" />
import { TrezorBridgeInterface } from '@rabby-wallet/eth-trezor-keyring/dist/trezor-bridge-interface';
import EventEmitter from 'events';
export default class TrezorOffscreenBridge implements TrezorBridgeInterface {
    isDeviceConnected: boolean;
    model: string;
    connectDevices: Set<string>;
    event: EventEmitter;
    init: TrezorBridgeInterface['init'];
    dispose: any;
    getPublicKey: any;
    ethereumSignTransaction: any;
    ethereumSignMessage: any;
    ethereumSignTypedData: any;
}
