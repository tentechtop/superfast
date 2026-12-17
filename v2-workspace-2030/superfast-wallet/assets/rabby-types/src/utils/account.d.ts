import { ChainWithBalance } from '@rabby-wallet/rabby-api/dist/types';
import { KeyringWithIcon } from 'consts';
import { DisplayChainWithWhiteLogo } from './chain';
export declare function generateAliasName({ keyringType, brandName, keyringCount, addressCount, }: {
    keyringType: string;
    brandName?: string;
    keyringCount?: number;
    addressCount?: number;
}): string;
export declare function pickKeyringThemeIcon(keyringClass?: KeyringWithIcon, options?: boolean | {
    needLightVersion?: boolean;
    purpleFirst?: boolean;
}): any;
export declare function normalizeChainList(chain_balances: ChainWithBalance[]): DisplayChainWithWhiteLogo[];
export declare function filterChainWithBalance(chainList: DisplayChainWithWhiteLogo[]): DisplayChainWithWhiteLogo[];
export declare function normalizeAndVaryChainList(chain_balances: ChainWithBalance[]): {
    chainList: DisplayChainWithWhiteLogo[];
    chainListWithValue: DisplayChainWithWhiteLogo[];
};
