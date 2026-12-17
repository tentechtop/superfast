/// <reference types="react" />
import { TokenApproval } from '@/background/service/openapi';
interface PopupApprovalCardProps {
    visible?: boolean;
    data?: TokenApproval | null;
    onClose?(): void;
}
declare const PopupApprovalCard: ({ data, visible, onClose, }: PopupApprovalCardProps) => JSX.Element;
export default PopupApprovalCard;
