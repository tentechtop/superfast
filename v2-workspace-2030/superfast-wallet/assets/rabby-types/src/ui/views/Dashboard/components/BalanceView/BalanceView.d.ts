/// <reference types="react" />
import type { Account } from '@/background/service/preference';
declare const BalanceView: ({ currentAccount, }: {
    currentAccount?: Account | null | undefined;
}) => JSX.Element;
export default BalanceView;
