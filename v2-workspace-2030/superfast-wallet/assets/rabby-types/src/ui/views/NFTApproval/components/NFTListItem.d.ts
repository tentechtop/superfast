/// <reference types="react" />
import { NFTApproval } from '@/background/service/openapi';
interface NFTListItemProps {
    item: NFTApproval;
    onDecline(item: any): void;
}
declare const NFTListItem: ({ item, onDecline }: NFTListItemProps) => JSX.Element;
export default NFTListItem;
