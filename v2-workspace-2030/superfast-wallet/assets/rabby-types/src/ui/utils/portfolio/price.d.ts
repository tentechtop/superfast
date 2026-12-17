import { WalletControllerType } from '../WalletContext';
export declare const getTokenHistoryPrice: (chain: string, ids: string[], time_at: number, wallet: WalletControllerType, isTestnet?: boolean) => Promise<Record<string, number> | null>;
