import React from 'react';
export declare const Card: ({ title, step, children, onBack, className, headerClassName, headerBlock, cardStyle, }: React.PropsWithChildren<{
    title?: React.ReactNode;
    step?: 2 | 1 | undefined;
    onBack?: (() => void) | undefined;
    className?: string | undefined;
    headerClassName?: string | undefined;
    headerBlock?: boolean | undefined;
    cardStyle?: React.CSSProperties | undefined;
}>) => JSX.Element;
