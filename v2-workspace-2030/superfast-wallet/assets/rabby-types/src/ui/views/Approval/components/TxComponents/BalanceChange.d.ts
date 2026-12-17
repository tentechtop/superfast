/// <reference types="react" />
import { CHAINS_ENUM } from 'consts';
import { BalanceChange as IBalanceChange, TokenItem } from 'background/service/openapi';
declare const BalanceChange: ({ data, version, }: {
    data?: IBalanceChange<TokenItem, import("background/service/openapi").TransferingNFTItem> | undefined;
    isSupport?: boolean | undefined;
    isGnosis?: boolean | undefined;
    chainEnum?: CHAINS_ENUM | undefined;
    version: 'v0' | 'v1' | 'v2';
}) => JSX.Element | null;
export default BalanceChange;
