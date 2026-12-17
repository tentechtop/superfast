import React from 'react';
export declare const Card: React.FC<{
    headline?: string;
    actionText?: string;
    onAction?: () => void;
    hasDivider?: boolean;
} & React.HTMLAttributes<HTMLDivElement>>;
export declare const CardTitle: React.FC<{
    headline: string;
    actionText?: string;
    onAction?: () => void;
    hasAction?: boolean;
}>;
