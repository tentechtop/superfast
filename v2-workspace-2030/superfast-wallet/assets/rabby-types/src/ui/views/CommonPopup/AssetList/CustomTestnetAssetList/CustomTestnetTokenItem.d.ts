import { CustomTestnetToken } from '@/background/service/customTestnet';
import React from 'react';
export interface Props {
    item: CustomTestnetToken;
    style?: React.CSSProperties;
    onClick?: () => void;
}
export declare const CustomTestnetTokenItem: React.FC<Props>;
