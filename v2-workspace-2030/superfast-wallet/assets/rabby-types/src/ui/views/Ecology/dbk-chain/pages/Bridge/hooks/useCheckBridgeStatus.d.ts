import { DbkBridgeHistoryItem } from '@rabby-wallet/rabby-api/dist/types';
import { useCreateViemClient } from './useCreateViemClient';
export declare const useCheckBridgeStatus: ({ list, clientL1, clientL2, }: {
    list: DbkBridgeHistoryItem[];
    clientL1: ReturnType<typeof useCreateViemClient>['clientL1'];
    clientL2: ReturnType<typeof useCreateViemClient>['clientL2'];
}) => import("ahooks/lib/useRequest/src/types").Result<{
    pendingCount: number;
    list: {
        status: import("viem/op-stack").GetWithdrawalStatusReturnType | "deposit-pending" | "withdraw-pending";
        user_addr: string;
        from_chain_id: string;
        to_chain_id: string;
        is_deposit: boolean;
        tx_id: string;
        create_at: number;
        from_token_amount: number;
        from_token_id: string;
    }[];
    dict: import("lodash").Dictionary<{
        status: import("viem/op-stack").GetWithdrawalStatusReturnType | "deposit-pending" | "withdraw-pending";
        user_addr: string;
        from_chain_id: string;
        to_chain_id: string;
        is_deposit: boolean;
        tx_id: string;
        create_at: number;
        from_token_amount: number;
        from_token_id: string;
    }>;
}, []>;
