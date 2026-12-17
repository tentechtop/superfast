/// <reference types="react" />
import { Account } from 'background/service/preference';
export declare const ownerPriority: ("Watch Address" | "HD Key Tree" | "Simple Key Pair" | "WalletConnect" | "BitBox02 Hardware" | "Trezor Hardware" | "Ledger Hardware" | "Onekey Hardware")[];
export interface AddressItemProps {
    account: Account;
    signed: boolean;
    onSelect(account: Account | null): void;
    checked: boolean;
}
export declare const AddressItem: ({ account, signed, onSelect, checked, }: AddressItemProps) => JSX.Element;
