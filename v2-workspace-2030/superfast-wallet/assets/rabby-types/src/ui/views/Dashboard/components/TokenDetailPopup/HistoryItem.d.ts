/// <reference types="react" />
import { TxDisplayItem, TxHistoryItem } from '@/background/service/openapi';
type HistoryItemProps = {
    data: TxDisplayItem | TxHistoryItem;
    canClickToken?: boolean;
    onClose?: () => void;
} & Pick<TxDisplayItem, 'cateDict' | 'projectDict' | 'tokenDict'>;
export declare const HistoryItem: ({ data, cateDict, projectDict, tokenDict, canClickToken, onClose, }: HistoryItemProps) => JSX.Element;
export {};
