/// <reference types="react" />
import { Props as TokenItemProps } from './TokenItem';
export interface Props {
    list?: TokenItemProps['item'][];
    isSearch: boolean;
    onFocusInput: () => void;
    onOpenAddEntryPopup: () => void;
    isNoResults?: boolean;
    blockedTokens?: TokenItemProps['item'][];
    customizeTokens?: TokenItemProps['item'][];
    isTestnet: boolean;
}
export declare const HomeTokenList: ({ list, onFocusInput, onOpenAddEntryPopup, isSearch, isNoResults, blockedTokens, customizeTokens, isTestnet, }: {
    list: any;
    onFocusInput: any;
    onOpenAddEntryPopup: any;
    isSearch: any;
    isNoResults: any;
    blockedTokens: any;
    customizeTokens: any;
    isTestnet: any;
}) => JSX.Element;
