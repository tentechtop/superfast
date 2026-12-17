/// <reference types="react" />
import { TxDisplayItem, TxHistoryItem } from '@/background/service/openapi';
type TxInterAddressExplainProps = {
    data: TxDisplayItem | TxHistoryItem;
} & Pick<TxDisplayItem, 'cateDict' | 'projectDict' | 'tokenDict'>;
export declare const TxInterAddressExplain: ({ data, projectDict, tokenDict, cateDict, }: TxInterAddressExplainProps) => JSX.Element;
export {};
