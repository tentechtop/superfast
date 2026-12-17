/// <reference types="react" />
import { NFTApprovalContract } from '@/background/service/openapi';
interface ApprovalCardProps {
    data?: NFTApprovalContract[];
    loading?: boolean;
    onSearch(): void;
    onDecline(item: any): void;
}
declare const NFTContractList: ({ data, loading, onSearch, onDecline, }: ApprovalCardProps) => JSX.Element;
export default NFTContractList;
