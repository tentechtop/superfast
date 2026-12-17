import { ReactNode } from 'react';
declare const WindowProvider: ({ children }: {
    children?: ReactNode;
}) => JSX.Element;
declare const useWindowContext: () => number | undefined;
export { WindowProvider, useWindowContext };
