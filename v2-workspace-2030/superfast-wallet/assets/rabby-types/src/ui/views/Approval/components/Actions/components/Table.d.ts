import { ReactNode } from 'react';
declare const Table: ({ children, className, }: {
    children: ReactNode;
    className?: string | undefined;
}) => JSX.Element;
declare const Col: ({ children, className, }: {
    children: ReactNode;
    className?: string | undefined;
}) => JSX.Element;
declare const Row: ({ children, isTitle, tip, className, wrap, itemsCenter, }: {
    children: ReactNode;
    isTitle?: boolean | undefined;
    tip?: string | undefined;
    className?: string | undefined;
    wrap?: boolean | undefined;
    itemsCenter?: boolean | undefined;
}) => JSX.Element;
export { Table, Col, Row };
