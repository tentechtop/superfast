import { ReactNode } from 'react';
export declare const SubTable: ({ children, className, target, }: {
    children: ReactNode;
    className?: string | undefined;
    target?: string | undefined;
}) => JSX.Element;
export declare const SubCol: ({ children, className, nested, }: {
    children: ReactNode;
    className?: string | undefined;
    nested?: boolean | undefined;
}) => JSX.Element;
export declare const SubRow: ({ children, isTitle, tip, className, itemsCenter, }: {
    children: ReactNode;
    isTitle?: boolean | undefined;
    tip?: string | undefined;
    className?: string | undefined;
    itemsCenter?: boolean | undefined;
}) => JSX.Element;
