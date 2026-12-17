import React, { ReactNode, FunctionComponent } from 'react';
import { FormInstance, FormProps } from 'antd';
import { AppColorsVariants } from '@/constant/theme';
import { StrayHeaderProps } from '../StrayHeader';
import { StrayFooterNavProps } from '../StrayFooter';
import './index.css';
interface StrayPageProps {
    header?: StrayHeaderProps;
    headerClassName?: string;
    children?: ReactNode;
    footerRender?: FunctionComponent;
    className?: string;
    backgroundClassName?: `bg-r-${keyof AppColorsVariants}`;
    spinning?: boolean;
    noPadding?: boolean;
    style?: React.CSSProperties;
}
declare const StrayPage: ({ header, headerClassName, children, footerRender, className, backgroundClassName, spinning, noPadding, style, }: StrayPageProps) => JSX.Element;
interface StrayPageWithButtonProps {
    header?: StrayHeaderProps;
    headerClassName?: string;
    form?: FormInstance<any>;
    formProps?: FormProps;
    initialValues?: any;
    onSubmit?(values: any): any;
    children: any;
    className?: string;
    backgroundClassName?: StrayPageProps['backgroundClassName'];
    spinning?: boolean;
    noPadding?: boolean;
    isScrollContainer?: boolean;
    disableKeyDownEvent?: boolean;
    custom?: boolean;
}
export declare const StrayPageWithButton: ({ header, headerClassName, style, form, formProps, onSubmit, children, onNextClick, onBackClick, backDisabled, nextDisabled, hasBack, hasDivider, initialValues, NextButtonContent, spinning, footerFixed, noPadding, isScrollContainer, className, backgroundClassName, disableKeyDownEvent, nextLoading, custom, }: StrayPageWithButtonProps & StrayFooterNavProps & {
    style?: React.CSSProperties | undefined;
}) => JSX.Element;
export default StrayPage;
