/// <reference types="react" />
import { Account } from 'background/service/preference';
import './style.less';
interface AccountSelectDrawerProps {
    onChange(account: Account): void;
    onCancel(): void;
    title: string;
    visible: boolean;
    isLoading?: boolean;
    networkId: string;
}
interface AccountItemProps {
    account: Account;
    checked: boolean;
    onSelect(account: Account): void;
    networkId: string;
}
export declare const AccountItem: ({ account, onSelect, checked, networkId, }: AccountItemProps) => JSX.Element;
declare const AccountSelectDrawer: ({ onChange, title, onCancel, visible, isLoading, networkId, }: AccountSelectDrawerProps) => JSX.Element;
export default AccountSelectDrawer;
