/// <reference types="react" />
import './style.less';
interface AddressViewProps {
    address: string;
    onClick?(): void;
    ellipsis?: boolean;
    showArrow?: boolean;
    className?: string;
    showImportIcon?: boolean;
    index?: number;
    showIndex?: boolean;
}
declare const _default: ({ address, onClick, ellipsis, showArrow, className, index, showIndex, }: AddressViewProps) => JSX.Element;
export default _default;
