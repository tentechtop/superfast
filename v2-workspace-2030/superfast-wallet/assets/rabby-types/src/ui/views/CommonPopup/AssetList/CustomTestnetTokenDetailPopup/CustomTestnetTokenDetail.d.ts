/// <reference types="react" />
import { CustomTestnetToken } from '@/background/service/customTestnet';
import './style.less';
interface TokenDetailProps {
    onClose?(): void;
    token: CustomTestnetToken;
    addToken(token: CustomTestnetToken): void;
    removeToken(token: CustomTestnetToken): void;
    variant?: 'add';
    isAdded?: boolean;
    canClickToken?: boolean;
    hideOperationButtons?: boolean;
}
export declare const CustomTestnetTokenDetail: ({ token, addToken, removeToken, variant, isAdded, onClose, canClickToken, hideOperationButtons, }: TokenDetailProps) => JSX.Element;
export {};
