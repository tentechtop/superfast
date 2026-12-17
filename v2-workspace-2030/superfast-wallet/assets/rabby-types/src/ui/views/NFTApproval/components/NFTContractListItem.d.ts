/// <reference types="react" />
import { NFTApprovalContract } from '@/background/service/openapi';
interface NFTContractListItemProps {
    item: NFTApprovalContract;
    onDecline(item: any): void;
}
declare const _default: import("react-redux").ConnectedComponent<({ item, onDecline }: NFTContractListItemProps) => JSX.Element, Omit<NFTContractListItemProps, never> & import("react-redux").ConnectProps>;
export default _default;
