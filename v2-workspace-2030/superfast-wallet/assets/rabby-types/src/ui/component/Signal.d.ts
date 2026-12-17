import React from 'react';
export interface Props {
    color: 'orange' | 'gray' | 'green';
    size?: 'small' | 'normal';
    isBadge?: boolean;
    className?: string;
}
export declare const Signal: React.FC<Props>;
