import { ReactNode } from 'react';
import './style.less';
interface CheckboxProps {
    checked: boolean;
    defaultChecked?: boolean;
    onChange?(checked: boolean): void;
    background?: string;
    unCheckBackground?: string;
    width?: string;
    height?: string;
    className?: string;
    checkBoxClassName?: string;
    children?: ReactNode;
    checkIcon?: ReactNode;
    type?: 'circle' | 'square';
}
declare const Checkbox: ({ checked, onChange, defaultChecked, background, unCheckBackground, type, width, height, checkBoxClassName, className, children, checkIcon, }: CheckboxProps) => JSX.Element;
export default Checkbox;
