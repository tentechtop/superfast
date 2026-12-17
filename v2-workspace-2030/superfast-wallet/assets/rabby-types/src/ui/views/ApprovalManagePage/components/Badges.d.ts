/// <reference types="react" />
import { ContractApprovalItem, SpenderInTokenApproval } from '@/utils/approval';
export declare function NFTItemBadge({ className, contractListItem, }: {
    className?: string;
    contractListItem: ContractApprovalItem['list'][number];
}): JSX.Element | null;
export declare function Permit2Badge({ className, contractSpender, }: {
    className?: string;
    contractSpender: SpenderInTokenApproval;
}): JSX.Element | null;
