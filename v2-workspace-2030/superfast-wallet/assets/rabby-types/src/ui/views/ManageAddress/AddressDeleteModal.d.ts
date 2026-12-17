/// <reference types="react" />
import { IDisplayedAccountWithBalance } from 'ui/models/accountToDisplay';
type DelectModalProps = {
    visible: boolean;
    onClose(): void;
    onSubmit(): void;
};
export declare const AddressDeleteModal: ({ visible, onClose, onSubmit, item, count, }: DelectModalProps & {
    item: IDisplayedAccountWithBalance;
    count: number;
}) => JSX.Element;
export {};
