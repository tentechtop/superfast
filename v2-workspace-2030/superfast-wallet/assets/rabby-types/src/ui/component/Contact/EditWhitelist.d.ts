/// <reference types="react" />
import { IDisplayedAccountWithBalance } from 'ui/models/accountToDisplay';
interface Props {
    onCancel(): void;
    onConfirm(list: string[]): void;
    whitelist: string[];
    accountsList: IDisplayedAccountWithBalance[];
}
declare const EditWhitelist: ({ onCancel, onConfirm, whitelist, accountsList, }: Props) => JSX.Element;
export default EditWhitelist;
