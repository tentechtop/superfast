import { ReactNode } from 'react';
import { SpinProps as AntdSpinProps } from 'antd';
interface SpinProps {
    children?: ReactNode;
    spinning?: boolean;
    className?: string;
    iconClassName?: string;
    size?: AntdSpinProps['size'];
}
declare const _default: ({ children, spinning, className, size, iconClassName, }: SpinProps) => JSX.Element;
export default _default;
