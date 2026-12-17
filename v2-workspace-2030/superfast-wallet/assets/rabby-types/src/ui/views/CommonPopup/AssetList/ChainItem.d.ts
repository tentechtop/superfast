import { DisplayChainWithWhiteLogo } from '@/ui/hooks/useCurrentBalance';
import React from 'react';
export interface ChainItemType extends DisplayChainWithWhiteLogo {
    percent: number;
}
export interface Props {
    item: ChainItemType;
    className?: string;
    onClick?(): void;
    inactive?: boolean;
}
export declare const ChainItem: React.FC<Props>;
export declare function sortChainWithValueDesc(a: ChainItemType | DisplayChainWithWhiteLogo, b: ChainItemType | DisplayChainWithWhiteLogo): number;
