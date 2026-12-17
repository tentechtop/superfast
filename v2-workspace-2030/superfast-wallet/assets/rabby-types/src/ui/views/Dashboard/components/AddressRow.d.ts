import React from 'react';
import { Account } from '@/background/service/preference';
declare function AddressRow({ data, index, style, copiedSuccess, handleClickChange, onCopy, }: {
    data: Account[];
    index: number;
    style: React.StyleHTMLAttributes<HTMLDivElement>;
    copiedSuccess?: boolean;
    handleClickChange?: (account: Account) => any;
    onCopy?: (account: Account) => void;
}): JSX.Element;
/**
 * @deprecated
 */
declare const _default: import("react-redux").ConnectedComponent<typeof AddressRow, Omit<{
    data: Account[];
    index: number;
    style: React.StyleHTMLAttributes<HTMLDivElement>;
    copiedSuccess?: boolean | undefined;
    handleClickChange?: ((account: Account) => any) | undefined;
    onCopy?: ((account: Account) => void) | undefined;
}, never> & import("react-redux").ConnectProps>;
export default _default;
