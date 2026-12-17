/// <reference types="react" />
import { TokenItem } from '@/background/service/openapi';
import './style.less';
interface TokenDetailProps {
    visible?: boolean;
    onClose?(): void;
    token?: TokenItem | null;
    variant?: 'add';
    canClickToken?: boolean;
    hideOperationButtons?: boolean;
}
export declare const TokenDetailPopup: ({ token, visible, onClose, variant, canClickToken, hideOperationButtons, }: TokenDetailProps) => JSX.Element;
export {};
