/// <reference types="react" />
import { NFTApproval, NFTApprovalContract, NFTApprovalResponse } from '@/background/service/openapi';
interface PopupSearchProps {
    visible: boolean;
    data?: NFTApprovalResponse | null;
    onClose?(): void;
    onDecline(p: {
        token?: NFTApproval;
        contract?: NFTApprovalContract;
    }): void;
}
declare const PopupSearch: ({ data, visible, onClose, onDecline, }: PopupSearchProps) => JSX.Element;
export default PopupSearch;
