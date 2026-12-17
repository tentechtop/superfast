import OldLatticeKeyring from '@rabby-wallet/eth-lattice-keyring';
import { LedgerHDPathType } from '../helper';
import HDPathType = LedgerHDPathType;
declare class LatticeKeyring extends OldLatticeKeyring {
    [x: string]: any;
    appName: string;
    static type: string;
    type: string;
    _getCreds(): Promise<any>;
    getCurrentAccounts(): Promise<any>;
    getAddresses(start: number, end: number): any;
    getHDPathBase(hdPathType: HDPathType): string;
    getInitialAccounts(): Promise<{
        LedgerLive: any;
        BIP44: any;
        Legacy: any;
    }>;
    setHDPathType(hdPathType: HDPathType): Promise<void>;
    getCurrentUsedHDPathType(): Promise<LedgerHDPathType>;
    getAccountInfo(address: any): Promise<any>;
}
export default LatticeKeyring;
