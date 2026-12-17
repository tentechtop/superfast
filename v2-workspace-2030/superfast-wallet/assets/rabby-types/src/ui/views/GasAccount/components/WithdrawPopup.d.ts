/// <reference types="react" />
import { PopupProps } from '@/ui/component/Popup';
export declare const WithdrawPopup: (props: PopupProps & {
    balance: number;
    handleRefreshHistory: () => void;
}) => JSX.Element;
