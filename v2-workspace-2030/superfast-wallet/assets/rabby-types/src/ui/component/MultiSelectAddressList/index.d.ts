/// <reference types="react" />
import './style.less';
export interface ISelectAccountItem {
    address: string;
    index: number;
}
interface MultiSelectAddressListArgs {
    accounts: ISelectAccountItem[];
    type: string;
    onChange?(arg: {
        address: string;
        index: number;
    }[]): void;
    value?: ISelectAccountItem[];
    importedAccounts?: string[];
}
declare const MultiSelectAddressList: ({ accounts, onChange, value, importedAccounts, }: MultiSelectAddressListArgs) => JSX.Element;
export default MultiSelectAddressList;
