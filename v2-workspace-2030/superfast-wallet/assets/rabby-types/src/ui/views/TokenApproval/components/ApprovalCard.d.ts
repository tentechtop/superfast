/// <reference types="react" />
import { TokenApproval } from '@/background/service/openapi';
interface ApprovalCardProps {
    data: TokenApproval;
}
declare const _default: import("react-redux").ConnectedComponent<({ data }: ApprovalCardProps) => JSX.Element, Omit<ApprovalCardProps, never> & import("react-redux").ConnectProps>;
export default _default;
