import React from 'react';
import { NFTItem } from '@/background/service/openapi';
import './style.less';
interface Props {
    onChange?(val: number): void;
    max?: number;
    min?: number;
    value?: number;
    nftItem: NFTItem;
    disabled?: boolean;
}
interface InputRef {
    focus(): void;
}
declare const NumberInput: React.ForwardRefExoticComponent<Props & React.RefAttributes<InputRef>>;
export default NumberInput;
