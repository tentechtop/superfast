/// <reference types="react" />
import { Account } from 'background/service/preference';
declare const AccountCard: ({ icons, alianName, account, isHideAmount, }: {
    icons?: {
        mnemonic: string;
        privatekey: string;
        watch: string;
    } | undefined;
    alianName?: string | null | undefined;
    account?: Account | undefined;
    isHideAmount?: boolean | undefined;
}) => JSX.Element;
export default AccountCard;
