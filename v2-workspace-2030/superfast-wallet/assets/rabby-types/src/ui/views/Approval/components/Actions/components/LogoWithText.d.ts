import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import React, { ReactNode } from 'react';
declare const LogoWithText: ({ logo, text, icon, logoRadius, logoSize, textStyle, className, id, }: {
    logo?: string | undefined;
    text: string | ReactNode;
    icon?: ReactNode;
    logoRadius?: string | undefined;
    logoSize?: number | undefined;
    textStyle?: React.CSSProperties | undefined;
    className?: string | undefined;
    hoverToken?: TokenItem | undefined;
    id?: string | undefined;
}) => JSX.Element;
export default LogoWithText;
