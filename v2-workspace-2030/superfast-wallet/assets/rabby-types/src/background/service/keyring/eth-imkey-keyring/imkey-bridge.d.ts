import { ETHSingleton } from '@imkey/web3-provider';
import { ImKeyBridgeInterface } from './imkey-bridge-interface';
export default class ImKeyBridge implements ImKeyBridgeInterface {
    app: ETHSingleton | null;
    private makeApp;
    private isUnlocked;
    unlock(): Promise<string> | Promise<void>;
    cleanUp(): Promise<void>;
    loopCount: number;
    invokeApp: ImKeyBridgeInterface['invokeApp'];
}
