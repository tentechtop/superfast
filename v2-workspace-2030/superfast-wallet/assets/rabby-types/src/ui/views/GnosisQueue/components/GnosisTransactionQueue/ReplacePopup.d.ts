/// <reference types="react" />
interface ReplacePopupProps {
    visible?: boolean;
    onClose?: () => void;
    onSelect?: (value: string) => void;
}
export declare const ReplacePopup: ({ visible, onClose, onSelect, }: ReplacePopupProps) => JSX.Element;
export {};
