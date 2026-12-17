/// <reference types="react" />
import { DbkBridgeHistoryItem } from '@rabby-wallet/rabby-api/dist/types';
import { DbkBridgeStatus } from '../../../utils';
interface ActivityPopupProps {
    visible?: boolean;
    onClose?: () => void;
    data: DbkBridgeHistoryItem[];
    onWithdrawStep: (item: DbkBridgeHistoryItem, status: DbkBridgeStatus) => void;
    statusDict: Record<string, DbkBridgeHistoryItem & {
        status: DbkBridgeStatus;
    }>;
    loadMore: () => void;
}
export declare const ActivityPopup: ({ visible, onClose, data, statusDict, onWithdrawStep, loadMore, }: ActivityPopupProps) => JSX.Element;
export {};
