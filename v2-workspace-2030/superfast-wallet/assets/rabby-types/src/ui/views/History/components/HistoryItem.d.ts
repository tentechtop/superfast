/// <reference types="react" />
import { TxDisplayItem, TxHistoryItem } from '@/background/service/openapi';
export type HistoryItemActionContext = {
    parsedInputData: string;
};
type HistoryItemProps = {
    data: TxDisplayItem | TxHistoryItem;
    onViewInputData?: (ctx: HistoryItemActionContext) => void;
    isTestnet?: boolean;
} & Pick<TxDisplayItem, 'cateDict' | 'projectDict' | 'tokenDict'>;
export declare const HistoryItem: ({ data, cateDict, projectDict, tokenDict, onViewInputData, isTestnet, }: HistoryItemProps) => JSX.Element;
export {};
