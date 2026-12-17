/// <reference types="react" />
import { ApprovalItem } from '@/utils/approval';
type Props = {
    data: ApprovalItem[];
    index: number;
    setSize?: (i: number, h: number) => void;
    onClick?: (item: ApprovalItem) => void;
};
export declare const ApprovalContractItem: ({ data, index, setSize, onClick: onSelect, }: Props) => JSX.Element;
export {};
