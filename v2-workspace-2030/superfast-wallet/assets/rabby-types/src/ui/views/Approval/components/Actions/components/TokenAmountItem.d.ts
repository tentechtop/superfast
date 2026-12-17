import React from 'react';
interface Props {
    amount: number | string;
    logoUrl: string;
    onEdit?: () => void;
    balance?: string;
}
export declare const TokenAmountItem: React.FC<Props>;
export {};
