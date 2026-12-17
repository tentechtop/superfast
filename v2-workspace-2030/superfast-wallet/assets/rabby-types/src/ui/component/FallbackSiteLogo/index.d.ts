import React from 'react';
import './style.less';
declare const FallbackImage: ({ url, origin, width, height, className, style, onClick, }: {
    url: string;
    origin: string;
    width: string;
    height?: string | undefined;
    className?: string | undefined;
    style?: React.CSSProperties | undefined;
    onClick?(): void;
}) => JSX.Element;
export default FallbackImage;
