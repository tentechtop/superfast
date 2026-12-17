import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
export interface Props {
    token: TokenItem;
    isNft?: boolean;
    canClickToken?: boolean;
    onClose?: () => void;
}
export declare const TokenLabel: React.FC<Props>;
