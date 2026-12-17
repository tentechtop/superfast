import React from 'react';
import { Account } from '@/background/service/preference';
export declare const useGasAccountRefresh: () => {
    refreshId: number;
    refresh: () => void;
};
export declare const useGasAccountSign: () => {
    sig: string | undefined;
    accountId: string | undefined;
};
export declare const useGasAccountInfo: () => {
    loading: boolean;
    value: {
        account: import("@rabby-wallet/rabby-api/dist/types").GasAccountInfo;
    } | undefined;
};
export declare const useGasAccountMethods: () => {
    login: (account: Account) => Promise<void>;
    logout: () => Promise<void>;
};
export declare const useGasAccountLogin: ({ loading, value, }: ReturnType<typeof useGasAccountInfo>) => {
    login: (account: Account) => Promise<void>;
    logout: () => Promise<void>;
    isLogin: boolean;
};
export declare const useGasAccountHistory: () => {
    loading: boolean;
    txList: {
        rechargeList: {
            amount: number;
            chain_id: string;
            create_at: number;
            gas_account_id: string;
            tx_id: string;
            user_addr: string;
        }[];
        withdrawList: {
            amount: number;
            chain_id: string;
            create_at: number;
            gas_account_id: string;
            tx_id: string;
            user_addr: string;
        }[];
        list: {
            id: string;
            chain_id: string;
            create_at: number;
            gas_cost_usd_value: number;
            gas_account_id: string;
            tx_id: string;
            usd_value: number;
            user_addr: string;
            history_type: "tx" | "withdraw" | "recharge";
            source: string;
        }[];
        totalCount: number;
    } | undefined;
    loadingMore: boolean;
    ref: React.RefObject<HTMLDivElement>;
};
export declare const useAml: () => boolean | undefined;
