import { IDisplayedAccountWithBalance } from '@/ui/models/accountToDisplay';
export type DisplayedAccount = IDisplayedAccountWithBalance & {
    hdPathBasePublicKey?: string;
    hdPathType?: string;
};
export type TypeKeyringGroup = {
    name: string;
    index?: number;
    list: DisplayedAccount[];
    type: string;
    brandName?: string;
    publicKey?: string;
    hdPathBasePublicKey?: string;
    hdPathType?: string;
};
export declare const getWalletTypeName: (s: string) => string;
export declare const getTypeGroup: (arr: DisplayedAccount[]) => TypeKeyringGroup;
export declare const getWalletScore: (s: TypeKeyringGroup[] | IDisplayedAccountWithBalance[]) => any;
export declare const useWalletTypeData: () => {
    accountGroup: readonly [Record<string, TypeKeyringGroup>, string[]] | undefined;
    loading: boolean;
    highlightedAddresses: import("../../../background/service/preference").IHighlightedAddress[];
};
export declare const useBackUp: () => (publicKey: string, index: any) => Promise<void>;
