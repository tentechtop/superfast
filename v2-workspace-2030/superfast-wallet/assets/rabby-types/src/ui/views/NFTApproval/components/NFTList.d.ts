/// <reference types="react" />
import { NFTApproval } from '@/background/service/openapi';
interface ApprovalCardProps {
    data?: NFTApproval[];
    loading?: boolean;
    onSearch(): void;
    onDecline(item: NFTApproval): void;
}
declare const _default: import("react-redux").ConnectedComponent<({ data, loading, onSearch, onDecline }: ApprovalCardProps) => JSX.Element, Omit<ApprovalCardProps, never> & import("react-redux").ConnectProps>;
export default _default;
