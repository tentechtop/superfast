/// <reference types="react" />
import { TokenItem } from 'background/service/openapi';
import './style.less';
interface TokenDetailProps {
    onClose?(): void;
    token: TokenItem;
    addToken(token: TokenItem): void;
    removeToken(token: TokenItem): void;
    variant?: 'add';
    isAdded?: boolean;
    canClickToken?: boolean;
    hideOperationButtons?: boolean;
}
declare const TokenDetail: ({ token, addToken, removeToken, variant, isAdded, onClose, canClickToken, hideOperationButtons, }: TokenDetailProps) => JSX.Element;
export default TokenDetail;
