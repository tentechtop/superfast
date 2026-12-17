/// <reference types="react" />
import { ApprovalSpenderItemToBeRevoked } from '@/utils-isomorphic/approve';
import { ApprovalItem } from '@/utils/approval';
export declare const RevokeApprovalModal: (props: {
    item?: ApprovalItem | undefined;
    visible: boolean;
    onClose: () => void;
    className?: string | undefined;
    revokeList?: ApprovalSpenderItemToBeRevoked[] | undefined;
    onConfirm: (items: ApprovalSpenderItemToBeRevoked[]) => void;
}) => JSX.Element | null;
