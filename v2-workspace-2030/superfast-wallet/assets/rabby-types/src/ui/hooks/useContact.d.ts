export declare function useContactAccounts(): {
    getAddressNote: (addr: any) => string;
    isAddrOnContactBook: (address?: string) => false | import("../models/accountToDisplay").IDisplayedAccountWithBalance | undefined;
    fetchContactAccounts: () => void;
};
