import { DisplayChainWithWhiteLogo } from '@/utils/chain';
/** @deprecated import from '@/utils/chain' directly  */
export type { DisplayChainWithWhiteLogo };
export default function useCurrentBalance(account: string | undefined, opts?: {
    noNeedBalance?: boolean;
    update?: boolean;
    /**
     * @description in the future, only nonce >= 0, the fetching will be triggered
     */
    nonce?: number;
    initBalanceFromLocalCache?: boolean;
}): {
    balance: number | null;
    matteredChainBalances: DisplayChainWithWhiteLogo[];
    chainBalancesWithValue: DisplayChainWithWhiteLogo[];
    isCurrentBalanceExpired: () => Promise<boolean>;
    success: boolean;
    balanceLoading: boolean;
    balanceFromCache: boolean;
    refreshBalance: () => Promise<void>;
    fetchBalance: (force?: boolean) => Promise<void>;
    missingList: string[] | undefined;
};
