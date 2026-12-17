/// <reference types="react" />
import { DisplayedAccount } from './hooks';
import { IHighlightedAddress } from '@/background/service/preference';
import { IDisplayedAccountWithBalance } from 'ui/models/accountToDisplay';
export declare const AccountList: ({ list, highlightedAddresses, handleOpenDeleteModal, updateIndex, }: {
    list?: DisplayedAccount[] | undefined;
    highlightedAddresses?: IHighlightedAddress[] | undefined;
    handleOpenDeleteModal: (list: IDisplayedAccountWithBalance[], deleteGroup?: boolean) => void;
    updateIndex: (b: boolean) => void;
}) => JSX.Element | null;
