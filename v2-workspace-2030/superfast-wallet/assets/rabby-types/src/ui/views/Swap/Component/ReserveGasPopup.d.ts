/// <reference types="react" />
import { CHAINS_ENUM } from '@debank/common';
import { GasLevel } from '@rabby-wallet/rabby-api/dist/types';
import { PopupProps } from '@/ui/component/Popup';
export type GasLevelType = keyof typeof SORT_SCORE;
interface ReserveGasContentProps {
    chain: CHAINS_ENUM;
    gasList?: GasLevel[];
    limit: number;
    selectedItem?: GasLevelType | string;
    onGasChange: (gasLevel: GasLevel) => void;
    rawHexBalance?: string | number;
}
declare const SORT_SCORE: {
    fast: number;
    normal: number;
    slow: number;
    custom: number;
};
export declare const ReserveGasPopup: (props: ReserveGasContentProps & PopupProps) => JSX.Element;
export declare const SendReserveGasPopup: (props: ReserveGasContentProps & Omit<PopupProps, "onCancel" | "onClose"> & {
    onClose?: ((gasLevel?: GasLevel | null) => void) | undefined;
    onCancel?: ((gasLevel?: GasLevel | null) => void) | undefined;
}) => JSX.Element;
export {};
