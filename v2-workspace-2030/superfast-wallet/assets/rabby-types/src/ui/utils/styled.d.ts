import React from 'react';
/**
 * @description return one valid css selector from styled-components
 */
export declare const getStyledComponentId: (jsxComponent: string | ((React.Component<any, any, any> | React.FC<any> | ((...args: any[]) => JSX.Element)) & {
    styledComponentId?: string | undefined;
})) => `.${string}` | 'NO_SELECTOR';
export declare const styid: (jsxComponent: string | ((React.Component<any, any, any> | React.FC<any> | ((...args: any[]) => JSX.Element)) & {
    styledComponentId?: string | undefined;
})) => `.${string}` | 'NO_SELECTOR';
export declare const fadeColor: ({ hex, fade, }: {
    hex?: string | ((props: any) => string) | undefined;
    fade?: number | undefined;
}) => string | ((props: any) => string | any);
