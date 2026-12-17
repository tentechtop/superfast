import React, { ReactNode } from 'react';
interface StrayFooterProps {
    className?: string;
    children: ReactNode;
    isFixed?: boolean;
}
export interface StrayFooterNavProps {
    onNextClick?(e?: any): void;
    onBackClick?(): void;
    backDisabled?: boolean;
    nextDisabled?: boolean;
    nextLoading?: boolean;
    hasBack?: boolean;
    hasDivider?: boolean;
    className?: string;
    NextButtonContent?: React.ReactNode;
    BackButtonContent?: React.ReactNode;
    footerFixed?: boolean;
}
interface CompoundedComponent extends React.MemoExoticComponent<React.FunctionComponent<StrayFooterProps>> {
    Nav: typeof StrayFooterNav;
}
declare const StrayFooter: CompoundedComponent;
declare const StrayFooterNav: React.MemoExoticComponent<({ onNextClick, onBackClick, backDisabled, nextDisabled, nextLoading, hasBack, hasDivider, NextButtonContent, BackButtonContent, className, footerFixed, }: StrayFooterNavProps) => JSX.Element>;
export default StrayFooter;
