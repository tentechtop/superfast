import { Summary } from '@rabby-wallet/rabby-api/dist/types';
export type SummaryData = Summary;
type Coin = SummaryData['coin_list'][number];
export type Tokens = SummaryData['token_list'][number];
type AssetsClassify = {
    coin_list: Coin[];
    token_list: Tokens[];
};
export declare const MINI_ASSET_ID = "__miniAssets__";
export declare const MINI_DEBT_ID = "__miniDebts__";
export declare const sumGrossWorth: (data: AssetsClassify) => {
    totalAssets: number;
    totalDebit: number;
    netWorth: number;
    _debitPercent: string;
    list: ({
        id: string;
        _value: number;
        symbol: string;
        logo_url: string;
        parent_coin_id?: string | undefined;
        token_uuids: string[];
        peg_token_uuids: string[];
        circulating_supply: number;
        total_supply: number;
        price: number;
        amount: number;
    } | {
        id: string;
        _value: number;
        chain: string;
        name: string;
        symbol: string;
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
    })[];
};
export type AssetSummaryItem = (Coin | Tokens) & {
    _value: number;
};
export type ContentScope = 'profile' | 'bundles';
export type AssetSummaryItemPercent = AssetSummaryItem & {
    _percent: number;
};
export type GrossAssets = {
    totalAssets: number;
    _totalAssets: string;
    totalDebit: number;
    _totalDebit: string;
    netWorth: number;
    _netWorth: string;
    _debitPercent: string;
    list: AssetSummaryItem[];
};
export type AssetChangeItem = {
    id: string;
    symbol: string;
    logo?: string;
    netWorthChangeValue: number;
    balanceDelta: number;
    priceDelta: number;
    isLoss: boolean;
};
export declare const groupAssets: (list?: AssetSummaryItem[], baseWorth?: number, smallBaseWorth?: number) => AssetSummaryItemPercent[];
export declare const compareAssets: (preAssets?: GrossAssets, nextAssets?: GrossAssets) => AssetChangeItem[] | undefined;
export {};
