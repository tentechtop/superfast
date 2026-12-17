import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { Dispatch, SetStateAction } from 'react';
export declare const BridgeShowMore: ({ openQuotesList, sourceName, sourceLogo, slippage, displaySlippage, onSlippageChange, fromToken, toToken, amount, toAmount, quoteLoading, slippageError, autoSlippage, isCustomSlippage, setAutoSlippage, setIsCustomSlippage, open, setOpen, type, isWrapToken, isBestQuote, showMEVGuardedSwitch, originPreferMEVGuarded, switchPreferMEV, recommendValue, openFeePopup, }: {
    open: boolean;
    setOpen: Dispatch<SetStateAction<boolean>>;
    openQuotesList: () => void;
    sourceName: string;
    sourceLogo: string;
    slippage: string;
    displaySlippage: string;
    onSlippageChange: (n: string) => void;
    showLoss?: boolean | undefined;
    fromToken?: TokenItem | undefined;
    toToken?: TokenItem | undefined;
    amount?: string | number | undefined;
    toAmount?: string | number | undefined;
    quoteLoading?: boolean | undefined;
    slippageError?: boolean | undefined;
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: (boolean: boolean) => void;
    setIsCustomSlippage: (boolean: boolean) => void;
    type: 'swap' | 'bridge';
    /**
     * for swap props
     */
    isWrapToken?: boolean | undefined;
    isBestQuote: boolean;
    showMEVGuardedSwitch?: boolean | undefined;
    originPreferMEVGuarded?: boolean | undefined;
    switchPreferMEV?: ((b: boolean) => void) | undefined;
    recommendValue?: number | undefined;
    openFeePopup: () => void;
}) => JSX.Element;
export declare const RecommendFromToken: ({ token, className, onOk, }: {
    token: TokenItem;
    className?: string | undefined;
    onOk: () => void;
}) => JSX.Element;
