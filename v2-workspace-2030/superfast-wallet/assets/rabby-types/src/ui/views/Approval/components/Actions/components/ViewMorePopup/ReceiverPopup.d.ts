import React from 'react';
import { Chain } from 'background/service/openapi';
import { ContractDesc, TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export interface ReceiverData {
    title?: string;
    address: string;
    chain: Chain;
    eoa: {
        id: string;
        bornAt: number;
    } | null;
    cex: {
        id: string;
        name: string;
        logo: string;
        bornAt: number;
        isDeposit: boolean;
        supportToken?: boolean;
    } | null;
    contract: Record<string, ContractDesc> | null;
    usd_value: number;
    hasTransfer: boolean;
    isTokenContract: boolean;
    name: string | null;
    onTransferWhitelist: boolean;
    token?: TokenItem;
    isLabelAddress?: boolean;
    labelAddressLogo?: string;
    hasReceiverMnemonicInWallet?: boolean;
    hasReceiverPrivateKeyInWallet?: boolean;
    rank?: number;
}
export interface Props {
    data: ReceiverData;
}
export interface ReceiverPopupProps extends Props {
    type: 'receiver';
}
export declare const ReceiverPopup: React.FC<Props>;
