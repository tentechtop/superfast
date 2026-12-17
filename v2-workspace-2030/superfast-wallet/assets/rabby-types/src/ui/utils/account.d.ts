export declare const sortAccountsByBalance: <T extends {
    address: string;
    balance: number;
}[]>(accounts: T) => T;
