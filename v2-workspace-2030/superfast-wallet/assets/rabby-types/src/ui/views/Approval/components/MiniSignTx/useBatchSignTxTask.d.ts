import { sendTransaction } from '@/ui/utils/sendTransaction';
import { Tx } from '@rabby-wallet/rabby-api/dist/types';
type TxStatus = 'sended' | 'signed' | 'idle' | 'failed';
type ListItemType = {
    tx: Tx;
    options: Omit<Parameters<typeof sendTransaction>[0], 'tx' | 'onProgress' | 'wallet'>;
    status: TxStatus;
    message?: string;
};
export declare const useBatchSignTxTask: ({ ga }: {
    ga?: Record<string, any> | undefined;
}) => {
    list: ListItemType[];
    init: (list: ListItemType[]) => void;
    start: () => Promise<void>;
    retry: () => Promise<void>;
    error: string;
    status: "active" | "idle" | "completed" | "paused";
    currentActiveIndex: number;
    total: number;
    txStatus: TxStatus;
    stop: () => void;
};
export type BatchSignTxTaskType = ReturnType<typeof useBatchSignTxTask>;
export {};
