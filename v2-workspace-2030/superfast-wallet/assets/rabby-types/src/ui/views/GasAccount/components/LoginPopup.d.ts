/// <reference types="react" />
import { PopupProps } from '@/ui/component/Popup';
export declare const GasACcountCurrentAddress: ({ account, twoColumn, }: {
    twoColumn?: boolean | undefined;
    account?: {
        address: string;
        type: string;
        brandName: string;
    } | undefined;
}) => JSX.Element;
export declare const GasAccountLoginPopup: (props: PopupProps) => JSX.Element;
