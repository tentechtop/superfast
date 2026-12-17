/// <reference types="react" />
import { TransactionHistoryItem } from '@/background/service/transactionHistory';
import { CANCEL_TX_TYPE } from '@/constant';
interface Props {
    visible?: boolean;
    onClose?: () => void;
    onCancelTx?: (mode: CANCEL_TX_TYPE) => void;
    tx: TransactionHistoryItem;
}
export declare const CancelTxPopup: ({ visible, onClose, onCancelTx, tx }: Props) => JSX.Element;
export {};
