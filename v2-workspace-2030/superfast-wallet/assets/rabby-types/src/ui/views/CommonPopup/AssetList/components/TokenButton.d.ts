import React from 'react';
import { AbstractPortfolioToken } from '@/ui/utils/portfolio/types';
interface TokenButtonPopupProps {
    visible?: boolean;
    onClose?: () => void;
    label: string;
    onClickButton?: () => void;
    tokens?: AbstractPortfolioToken[];
    onClickLink?: () => void;
    linkText?: string;
    buttonText?: string;
    description?: string;
    hiddenSubTitle?: boolean;
}
export declare function SpecialTokenListPopup({ visible, onClose, label, tokens, onClickLink, linkText, onClickButton, buttonText, description, hiddenSubTitle, }: TokenButtonPopupProps): JSX.Element;
export type Props = TokenButtonPopupProps;
export declare const TokenButton: React.FC<Props>;
export {};
