/// <reference types="react" />
import { Account } from 'background/service/preference';
declare const Scan: ({ uri, onRefresh, account, }: {
    uri: string;
    account: Account;
    onRefresh(): void;
}) => JSX.Element;
export default Scan;
