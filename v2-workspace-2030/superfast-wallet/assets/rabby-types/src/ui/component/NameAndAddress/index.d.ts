import React from 'react';
import { CHAINS_ENUM, ThemeIconType } from '@/constant';
import './index.less';
import ThemeIcon from '../ThemeMode/ThemeIcon';
interface NameAndAddressProps {
    className?: string;
    address: string;
    nameClass?: string;
    addressClass?: string;
    noNameClass?: string;
    openExternal?: boolean;
    externalIconProps?: Partial<React.ComponentProps<typeof ThemeIcon>>;
    chainEnum?: CHAINS_ENUM;
    copyIcon?: boolean | ThemeIconType;
    copyIconClass?: string;
    copyIconProps?: React.ComponentProps<typeof ThemeIcon>;
    addressSuffix?: React.ReactNode;
    tooltipAliasName?: boolean;
    /**
     * @description don't know why click event not be stopped when click copy icon,
     * just add this prop to fix it in some case.
     */
    __internalRestrainClickEventOnCopyIcon?: boolean;
}
declare const NameAndAddress: {
    ({ className, address, nameClass, addressClass, noNameClass, copyIconClass, openExternal, externalIconProps, chainEnum, copyIcon, copyIconProps, addressSuffix, tooltipAliasName, __internalRestrainClickEventOnCopyIcon, }: NameAndAddressProps): JSX.Element;
    SafeCopy(props: Omit<NameAndAddressProps, '__internalRestrainClickEventOnCopyIcon'>): JSX.Element;
};
export default NameAndAddress;
