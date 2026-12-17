import { ComponentPropsWithoutRef, PropsWithChildren } from 'react';
import { ReactNode } from 'react';
import { ThemeIconType } from '@/constant';
interface ItemProps extends ComponentPropsWithoutRef<'div'> {
    hoverBorder?: boolean;
    px?: number | string;
    py?: number | string;
    bgColor?: string;
    hoverBgColor?: string;
    className?: string;
    leftIcon?: ThemeIconType;
    rightIcon?: string | null;
    leftIconClassName?: string;
    rightIconClassName?: string;
    left?: ReactNode;
    right?: ReactNode;
    disabled?: boolean;
}
export declare const Item: (props: PropsWithChildren<ItemProps>) => JSX.Element;
interface BlueHeaderProps extends ComponentPropsWithoutRef<'div'> {
    onBack?: () => void;
    showBackIcon?: boolean;
    className?: string;
    leftIconClassName?: string;
    fixed?: boolean;
    fillClassName?: string;
}
export declare const BlueHeader: ({ onBack, showBackIcon, leftIconClassName, fillClassName, children, ...rest }: BlueHeaderProps) => JSX.Element;
export {};
