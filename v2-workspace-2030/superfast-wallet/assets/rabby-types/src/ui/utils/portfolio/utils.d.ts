import PQueue from 'p-queue';
import { WalletControllerType } from '../WalletContext';
import { PortfolioProject } from './types';
import { DisplayedProject } from './project';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export interface PortfolioItemToken extends TokenItem {
    claimable_amount?: number;
}
export declare const pQueue: PQueue<import("p-queue/dist/priority-queue").default, import("p-queue").QueueAddOptions>;
export declare const snapshot2Display: (projects?: PortfolioProject[]) => {
    list: Record<string, DisplayedProject>;
    netWorth: number;
};
export declare const portfolio2Display: (p: PortfolioProject, dict: Record<string, DisplayedProject>) => void;
export declare const patchPortfolioHistory: (portfolio: PortfolioProject, dict: Record<string, DisplayedProject>) => void;
export declare const loadPortfolioSnapshot: (userAddr: string, wallet: WalletControllerType) => Promise<import("@rabby-wallet/rabby-api/dist/types").ComplexProtocol[]>;
/**
 * @deprecated
 */
export declare const loadTestnetPortfolioSnapshot: (userAddr: string, wallet: WalletControllerType) => Promise<import("@rabby-wallet/rabby-api/dist/types").ComplexProtocol[]>;
export declare const batchLoadProjects: (user_id: string, projectIds: string[], wallet: WalletControllerType, isTestnet?: boolean) => Promise<import("@rabby-wallet/rabby-api/dist/types").ComplexProtocol[]>;
export declare const batchLoadHistoryProjects: (user_id: string, projectIds: string[], wallet: WalletControllerType, time_at?: number, isTestnet?: boolean) => Promise<import("@rabby-wallet/rabby-api/dist/types").ComplexProtocol[]>;
export declare const getMissedTokenPrice: (missedTokens: Record<string, Set<string>>, timeAt: number, wallet: WalletControllerType, isTestnet?: boolean) => Promise<Record<string, Record<string, number>> | undefined>;
export declare const chunk: <T>(input: T[], size?: number) => T[][];
