import React, { FunctionComponent } from 'react';
import { Account } from 'background/service/preference';
export interface AddressItemProps {
    account: {
        address: string;
        type: string;
        brandName: string;
        alianName?: string;
        index?: number;
    };
    keyring?: any;
    ActionButton?: FunctionComponent<{
        data: string;
        account: Account;
        keyring: any;
    }>;
    className?: string;
    hiddenAddresses?: {
        type: string;
        address: string;
    }[];
    onClick?(account: string, keyring: any, brandName: string): void;
    showAssets?: boolean;
    noNeedBalance?: boolean;
    currentAccount?: any;
    icon?: string;
    showNumber?: boolean;
    index?: number;
    editing?: boolean;
    showImportIcon?: boolean;
    showIndex?: boolean;
    importedAccount?: boolean;
    isMnemonics?: boolean;
    importedLength?: number;
    canEditing?(editing: boolean): void;
    stopEditing?: boolean;
    retriveAlianName?(): void;
    ellipsis?: boolean;
    showEditIcon?: boolean;
}
declare const AddressItem: React.MemoExoticComponent<React.ForwardRefExoticComponent<AddressItemProps & React.RefAttributes<unknown>>>;
export default AddressItem;
