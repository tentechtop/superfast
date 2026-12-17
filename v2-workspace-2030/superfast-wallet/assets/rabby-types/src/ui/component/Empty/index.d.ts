import React, { ReactNode } from 'react';
import './style.less';
interface EmptyProps {
    className?: string;
    style?: React.CSSProperties;
    children?: ReactNode;
    title?: ReactNode;
    desc?: ReactNode;
}
declare const Empty: ({ className, style, children, title, desc }: EmptyProps) => JSX.Element;
export default Empty;
