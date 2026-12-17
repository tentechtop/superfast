import { NFTItem } from '@/background/service/openapi';
import React from 'react';
import './style.less';
type AvatarProps = {
    content?: string;
    thumbnail?: boolean;
    chain?: string;
    type?: NFTItem['content_type'];
    className?: string;
    style?: React.CSSProperties;
    onPreview?: (e: any) => void;
    amount?: number;
    unknown?: string;
};
declare const NFTAvatar: ({ thumbnail, type, content, chain, className, style, onPreview, unknown, amount, }: AvatarProps) => JSX.Element;
export default NFTAvatar;
