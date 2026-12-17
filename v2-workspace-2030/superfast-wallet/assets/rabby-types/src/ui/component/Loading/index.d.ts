import React, { ReactNode } from 'react';
import './style.less';
interface CopyProps {
    className?: string;
    style?: React.CSSProperties;
    children?: ReactNode;
    loading?: boolean;
}
declare const Loading: ({ className, style, children, loading }: CopyProps) => JSX.Element | null;
export default Loading;
