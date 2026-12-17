import { PreferenceStore } from '@/background/service/preference';
declare const _default: {
    version: number;
    migrator(data: {
        preference: PreferenceStore | undefined;
    }): Promise<{
        preference: {
            locale: string;
            currentAccount?: import("@/background/service/preference").Account | null | undefined;
            externalLinkAck?: boolean | undefined;
            hiddenAddresses?: import("@/background/service/preference").Account[] | undefined;
            balanceMap?: {
                [address: string]: import("@rabby-wallet/rabby-api/dist/types").TotalBalanceResponse;
            } | undefined;
            curvePointsMap?: {
                [address: string]: {
                    timestamp: number;
                    usd_value: number;
                }[];
            } | undefined;
            testnetBalanceMap?: {
                [address: string]: import("@rabby-wallet/rabby-api/dist/types").TotalBalanceResponse;
            } | undefined;
            useLedgerLive?: boolean | undefined;
            watchAddressPreference?: Record<string, number> | undefined;
            isDefaultWallet?: boolean | undefined;
            lastTimeSendToken?: Record<string, import("@rabby-wallet/rabby-api/dist/types").TokenItem> | undefined;
            highligtedAddresses?: import("@/background/service/preference").IHighlightedAddress[] | undefined;
            walletSavedList?: any[] | undefined;
            alianNames?: Record<string, string> | undefined;
            initAlianNames?: boolean | undefined;
            gasCache?: import("@/background/service/preference").GasCache | undefined;
            currentVersion?: string | undefined;
            firstOpen?: boolean | undefined;
            pinnedChain?: string[] | undefined;
            addedToken?: import("@/background/service/preference").addedToken | undefined;
            tokenApprovalChain?: Record<string, import("@debank/common").CHAINS_ENUM> | undefined;
            nftApprovalChain?: Record<string, import("@debank/common").CHAINS_ENUM> | undefined;
            sendLogTime?: number | undefined;
            needSwitchWalletCheck?: boolean | undefined;
            lastSelectedSwapPayToken?: Record<string, import("@rabby-wallet/rabby-api/dist/types").TokenItem> | undefined;
            lastSelectedGasTopUpChain?: Record<string, import("@debank/common").CHAINS_ENUM> | undefined;
            sendEnableTime?: number | undefined;
            customizedToken?: import("@/background/service/preference").Token[] | undefined;
            blockedToken?: import("@/background/service/preference").Token[] | undefined;
            collectionStarred?: import("@/background/service/preference").Token[] | undefined;
            autoLockTime?: number | undefined;
            hiddenBalance?: boolean | undefined;
            isShowTestnet?: boolean | undefined;
            themeMode?: import("../constant").DARK_MODE_TYPE | undefined;
            addressSortStore?: import("@/background/service/preference").AddressSortStore | undefined;
            safeSelfHostConfirm?: Record<string, boolean> | undefined;
            reserveGasOnSendToken?: boolean | undefined;
            isHideEcologyNoticeDict?: Record<string | number, boolean> | undefined;
        };
    } | undefined>;
};
export default _default;
