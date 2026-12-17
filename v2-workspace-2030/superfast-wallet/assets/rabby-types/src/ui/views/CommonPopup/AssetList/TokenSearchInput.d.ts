import { Input } from 'antd';
import React from 'react';
export interface Props {
    onSearch?: (value: string) => void;
    onFocus?: () => void;
    onBlur?: () => void;
    className?: string;
}
export declare const TokenSearchInput: React.ForwardRefExoticComponent<Props & React.RefAttributes<Input>>;
