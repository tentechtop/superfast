import { CHAINS_ENUM } from '@debank/common';
import { TxPushType } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
interface BroadcastModeProps {
    value: {
        type: TxPushType;
        lowGasDeadline?: number;
    };
    onChange?: (value: {
        type: TxPushType;
        lowGasDeadline?: number;
    }) => void;
    className?: string;
    style?: React.CSSProperties;
    chain: CHAINS_ENUM;
    isSpeedUp?: boolean;
    isCancel?: boolean;
    isGasTopUp?: boolean;
}
export declare const BroadcastMode: ({ value, onChange, className, style, chain, isSpeedUp, isCancel, isGasTopUp, }: BroadcastModeProps) => JSX.Element;
export {};
