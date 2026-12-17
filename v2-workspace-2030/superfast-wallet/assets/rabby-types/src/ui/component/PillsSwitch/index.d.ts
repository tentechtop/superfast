import React from 'react';
import './index.less';
type Option = {
    key: string;
    label: string;
};
export type PillsSwitchProps<T extends readonly Option[] | Option[]> = React.HTMLAttributes<HTMLDivElement> & {
    value?: T[number]['key'];
    options?: T;
    onTabChange?: (key: T[number]['key']) => any;
    itemClassname?: string;
    itemClassnameActive?: string;
    itemClassnameInActive?: string;
};
export default function PillsSwitch<T extends readonly Option[] | Option[]>({ options, value, onTabChange, itemClassname, itemClassnameActive, itemClassnameInActive, ...props }: React.PropsWithoutRef<PillsSwitchProps<T>>): JSX.Element;
export {};
