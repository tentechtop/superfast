/// <reference types="react" />
interface PaginationProps {
    current: number;
    onChange: (page: number) => void;
}
declare const Pagination: ({ current, onChange }: PaginationProps) => JSX.Element;
export default Pagination;
