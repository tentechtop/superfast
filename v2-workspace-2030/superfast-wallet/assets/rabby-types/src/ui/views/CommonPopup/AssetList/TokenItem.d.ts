import React from 'react';
import { AbstractPortfolioToken } from '@/ui/utils/portfolio/types';
export interface Props {
    item: AbstractPortfolioToken;
    style?: React.CSSProperties;
    onClick?: () => void;
}
export declare const TokenItem: React.FC<Props>;
