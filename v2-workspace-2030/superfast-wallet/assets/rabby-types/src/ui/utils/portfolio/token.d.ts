import { Dayjs } from 'dayjs';
import { DisplayedProject } from './project';
import { AbstractPortfolioToken } from './types';
export declare const useTokens: (userAddr: string | undefined, timeAt?: Dayjs, visible?: boolean, updateNonce?: number, chainServerId?: string, isTestnet?: boolean) => {
    netWorth: number;
    isLoading: boolean | undefined;
    tokens: AbstractPortfolioToken[];
    customizeTokens: AbstractPortfolioToken[];
    blockedTokens: AbstractPortfolioToken[];
    hasValue: boolean;
    updateData: () => Promise<void>;
    walletProject: DisplayedProject | undefined;
};
