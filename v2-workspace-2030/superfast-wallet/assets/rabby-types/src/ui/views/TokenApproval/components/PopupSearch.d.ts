/// <reference types="react" />
import { TokenApproval } from '@/background/service/openapi';
interface PopupSearchProps {
    visible: boolean;
    data: TokenApproval[];
    onClose?(): void;
}
declare const PopupSearch: ({ data, visible, onClose }: PopupSearchProps) => JSX.Element;
export default PopupSearch;
