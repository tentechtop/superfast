/// <reference types="react" />
import { CustomTestnetToken } from '@/background/service/customTestnet';
import './style.less';
interface TokenDetailProps {
    visible?: boolean;
    onClose?(): void;
    token?: CustomTestnetToken | null;
    canClickToken?: boolean;
    hideOperationButtons?: boolean;
    isAdded?: boolean;
    onAdd?(token: CustomTestnetToken): void;
    onRemove?(token: CustomTestnetToken): void;
}
export declare const CustomTestnetTokenDetailPopup: ({ token, visible, onClose, onAdd, onRemove, }: TokenDetailProps) => JSX.Element;
export {};
