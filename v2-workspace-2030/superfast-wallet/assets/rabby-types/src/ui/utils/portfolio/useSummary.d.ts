export declare const useSummary: (addr: string | undefined, chain: string | null, updateNonce?: number) => {
    list: ({
        symbol: string;
        id: string;
        logo_url: string;
        parent_coin_id?: string | undefined;
        token_uuids: string[];
        peg_token_uuids: string[];
        circulating_supply: number;
        total_supply: number;
        price: number;
        amount: number;
        _value: number;
        _percent: number;
    } | {
        symbol: string;
        id: string;
        chain: string;
        name: string;
        display_symbol?: string | undefined;
        optimized_symbol: string;
        decimals: number;
        logo_url?: string | undefined;
        protocol_id: string;
        price: number;
        is_verified: boolean;
        is_core: boolean;
        is_wallet: boolean;
        time_at?: number | undefined;
        amount: number;
        _value: number;
        _percent: number;
    })[];
    loading: boolean;
};
