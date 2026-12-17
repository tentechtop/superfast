/// <reference types="react" />
export interface StrayHeaderProps {
    title?: string;
    secondTitle?: string;
    subTitle?: string;
    center?: boolean;
    className?: string;
}
declare const Header: ({ title, subTitle, secondTitle, center, className, }: StrayHeaderProps) => JSX.Element;
export default Header;
