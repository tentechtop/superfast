/// <reference types="react" />
import { IDisplayedAccountWithBalance } from 'ui/models/accountToDisplay';
declare const AccountItem: ({ account, disabled, onClick, }: {
    account: IDisplayedAccountWithBalance;
    disabled?: boolean | undefined;
    onClick?(account: IDisplayedAccountWithBalance): void;
}) => JSX.Element;
export default AccountItem;
