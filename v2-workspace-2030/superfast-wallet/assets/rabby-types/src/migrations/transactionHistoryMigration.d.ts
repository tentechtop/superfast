import { TxHistoryStore } from 'background/service/transactionHistory';
declare const _default: {
    version: number;
    migrator(data: {
        txHistory: TxHistoryStore | undefined;
    }): Promise<{
        txHistory: TxHistoryStore | undefined;
    } | undefined>;
};
export default _default;
