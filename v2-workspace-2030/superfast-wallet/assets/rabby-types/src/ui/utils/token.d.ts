import { BigNumber } from 'bignumber.js';
import { GasLevel, TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { providers } from 'ethers';
import { AbstractPortfolioToken } from './portfolio/types';
import { CustomTestnetToken } from '@/background/service/customTestnet';
import { CHAINS_ENUM } from '@/constant';
export declare const geTokenDecimals: (id: string, provider: providers.JsonRpcProvider) => Promise<any>;
export declare const getTokenName: (id: string, provider: providers.JsonRpcProvider) => Promise<any>;
export declare const getTokenSymbol: (token?: Partial<Pick<TokenItem, 'display_symbol' | 'symbol' | 'optimized_symbol'>>) => string;
export declare const ellipsisTokenSymbol: (text: string, length?: number) => string;
export declare const abstractTokenToTokenItem: (token: AbstractPortfolioToken) => TokenItem;
export declare const customTestnetTokenToTokenItem: (token: CustomTestnetToken) => TokenItem;
export declare const isTestnetTokenItem: (token: TokenItem) => boolean | undefined;
export declare function checkIfTokenBalanceEnough(token: TokenItem, options?: {
    gasList?: GasLevel[];
    gasLimit?: number;
}): {
    normalLevel: GasLevel | undefined;
    isNormalEnough: boolean;
    isSlowEnough: boolean;
    slowLevel: GasLevel | undefined;
    customLevel: GasLevel | undefined;
};
export declare function tokenAmountBn(token: TokenItem): BigNumber;
export declare function getChainDefaultToken(chain: CHAINS_ENUM): TokenItem;
