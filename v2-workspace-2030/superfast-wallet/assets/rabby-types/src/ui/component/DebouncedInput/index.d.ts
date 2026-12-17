import React from 'react';
import { InputProps } from 'antd';
/**
 * @description same as antd's Input, but with debounce
 */
declare const DebouncedInput: React.ForwardRefExoticComponent<Omit<InputProps, "value" | "onChange"> & {
    value?: string | undefined;
    onChange?: ((value: string) => any) | undefined;
    debounce?: number | undefined;
} & React.RefAttributes<unknown>>;
export default DebouncedInput;
