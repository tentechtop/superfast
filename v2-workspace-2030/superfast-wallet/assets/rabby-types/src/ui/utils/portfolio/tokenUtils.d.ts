import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { DisplayedProject } from './project';
import { WalletControllerType } from '../WalletContext';
export declare const queryTokensCache: (user_id: string, wallet: WalletControllerType, isTestnet?: boolean) => Promise<TokenItem[]>;
export declare const batchQueryTokens: (user_id: string, wallet: WalletControllerType, chainId?: string, isTestnet?: boolean) => Promise<TokenItem[]>;
export declare const batchQueryHistoryTokens: (user_id: string, time_at: number, wallet: WalletControllerType, isTestnet?: boolean) => Promise<TokenItem[]>;
export declare const walletProject: DisplayedProject;
export declare const setWalletTokens: (p?: DisplayedProject, tokensDict?: Record<string, TokenItem[]>) => void;
export declare const sortWalletTokens: (wallet: DisplayedProject) => import("./project").DisplayedToken[];
