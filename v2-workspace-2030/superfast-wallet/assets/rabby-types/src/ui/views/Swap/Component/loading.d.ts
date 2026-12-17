/// <reference types="react" />
type QuoteListLoadingProps = {
    fetchedList?: string[];
};
export declare const QuoteLoading: ({ logo, name, }: {
    logo: string;
    name: string;
}) => JSX.Element;
export declare const QuoteListLoading: ({ fetchedList: dataList, }: QuoteListLoadingProps) => JSX.Element;
export declare const BestQuoteLoading: () => JSX.Element;
export {};
