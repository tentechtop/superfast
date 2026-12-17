type AccountWithAliasName = {
    address: string;
    alias?: string;
};
export declare const useApprovalAlias: () => {
    accountMap: Record<string, AccountWithAliasName>;
    add: (address: string) => Promise<AccountWithAliasName[] | undefined>;
    update: (address: string, alias: string) => void;
};
export {};
