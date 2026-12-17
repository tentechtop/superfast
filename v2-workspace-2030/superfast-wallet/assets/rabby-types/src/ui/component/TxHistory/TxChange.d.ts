/// <reference types="react" />
import { TxDisplayItem, TxHistoryItem } from '@/background/service/openapi';
type TokenChangeProps = {
    data: TxDisplayItem | TxHistoryItem;
    canClickToken?: boolean;
    onClose?: () => void;
} & Pick<TxDisplayItem, 'tokenDict'>;
export declare const TokenChange: ({ data: info, tokenDict, canClickToken, onClose, }: TokenChangeProps) => JSX.Element | null;
export {};
