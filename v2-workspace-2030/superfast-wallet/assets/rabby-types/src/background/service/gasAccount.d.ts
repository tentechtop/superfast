export type GasAccountRecord = {
    chain_id: string;
    token_id: string;
    amount: number;
};
export type GasAccountServiceStore = {
    accountId?: string;
    sig?: string;
    account?: {
        address: string;
        type: string;
        brandName: string;
    };
};
declare class GasAccountService {
    store: GasAccountServiceStore;
    init: () => Promise<void>;
    getGasAccountData: (key?: keyof GasAccountServiceStore) => string | {
        address: string;
        type: string;
        brandName: string;
    } | {
        accountId?: string | undefined;
        sig?: string | undefined;
        account?: {
            address: string;
            type: string;
            brandName: string;
        } | undefined;
    } | undefined;
    getGasAccountSig: () => {
        sig: string | undefined;
        accountId: string | undefined;
    };
    setGasAccountSig: (sig?: string, account?: GasAccountServiceStore['account']) => void;
}
declare const _default: GasAccountService;
export default _default;
