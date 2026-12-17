/// <reference types="react" />
import { DrawerProps } from 'antd';
declare const fee: {
    swap: {
        name: string;
        logo: string;
        rate: string;
    }[];
    bridge: {
        name: string;
        logo: string;
        rate: string;
    }[];
};
export declare const RabbyFeePopup: ({ visible, onClose, type, feeDexDesc, dexName, getContainer, }: {
    visible: boolean;
    onClose: () => void;
    type?: "swap" | "bridge" | undefined;
    dexName?: string | undefined;
    feeDexDesc?: string | undefined;
    getContainer?: DrawerProps['getContainer'];
}) => JSX.Element;
export {};
