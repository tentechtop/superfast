import React from 'react';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export declare const useLowCreditState: (toToken?: TokenItem) => {
    lowCreditToken: TokenItem | undefined;
    lowCreditVisible: boolean;
    setLowCreditToken: React.Dispatch<React.SetStateAction<TokenItem | undefined>>;
    setLowCreditVisible: React.Dispatch<React.SetStateAction<boolean>>;
};
export declare const LowCreditModal: ({ className, token, onCancel, visible, }: {
    visible: boolean;
    onConfirm?: (() => void) | undefined;
    onCancel?: (() => void) | undefined;
    className?: string | undefined;
    token?: TokenItem | undefined;
}) => JSX.Element | null;
