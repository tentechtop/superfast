import { ReactNode } from 'react';
import './style.less';
interface FieldProps {
    children: ReactNode;
    leftIcon?: ReactNode;
    rightIcon: ReactNode;
    onClick?(): void;
    className?: string;
    subText?: string;
    showWalletConnect?: boolean;
    brand?: string | null;
    callback?(): void;
    unselect?: boolean;
    address?: boolean;
}
declare const Field: ({ children, leftIcon, rightIcon, onClick, className, subText, showWalletConnect, brand, callback, unselect, address, }: FieldProps) => JSX.Element;
export default Field;
