/// <reference types="react" />
import { GasAccountCheckResult } from '@/background/service/openapi';
export type GasLessConfig = {
    button_text: string;
    before_click_text: string;
    after_click_text: string;
    logo: string;
    theme_color: string;
    dark_color: string;
};
export declare function GasLessNotEnough({ gasLessFailedReason, onChangeGasAccount, canGotoUseGasAccount, canDepositUseGasAccount, miniFooter, }: {
    url?: string;
    gasLessFailedReason?: string;
    onChangeGasAccount?: () => void;
    canGotoUseGasAccount?: boolean;
    canDepositUseGasAccount?: boolean;
    miniFooter?: boolean;
}): JSX.Element;
export declare function GasLessActivityToSign({ handleFreeGas, gasLessEnable, gasLessConfig, }: {
    handleFreeGas: () => void;
    gasLessEnable: boolean;
    gasLessConfig?: GasLessConfig;
}): JSX.Element;
export declare const GasLessAnimatedWrapper: import("styled-components").StyledComponent<"div", any, {}, never>;
export declare function GasAccountTips({ gasAccountCost, isGasAccountLogin, isWalletConnect, noCustomRPC, miniFooter, }: {
    gasAccountCost?: GasAccountCheckResult;
    isGasAccountLogin?: boolean;
    isWalletConnect?: boolean;
    noCustomRPC?: boolean;
    miniFooter?: boolean;
}): JSX.Element | null;
