import React from 'react';
export type WrappedComponentProps<T = {}> = {
    onFinished(...args: any[]): void;
    onCancel(): void;
    wallet: import('@/ui/utils').WalletControllerType;
} & T;
type FunctionalComponent<P = {}> = ((p: P) => JSX.Element | null) | React.FC<P>;
export declare const wrapModalPromise: <T extends {
    onFinished(...args: any[]): void;
    onCancel(): void;
    wallet: import('@/ui/utils').WalletControllerType;
}>(Component: FunctionalComponent<T>) => (props: Partial<T>) => Promise<void>;
export {};
