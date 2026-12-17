import { ReactNode } from 'react';
import './style.less';
interface FieldProps {
    children: ReactNode;
    leftIcon?: ReactNode;
    rightIcon: ReactNode;
    onClick?(): void;
    className?: string;
}
declare const Field: ({ children, leftIcon, rightIcon, onClick, className, }: FieldProps) => JSX.Element;
export default Field;
