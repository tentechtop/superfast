/// <reference types="react" />
export declare const SetReferralCode: ({ onSetCode, onOpen, onClose, visible, }: {
    onSetCode: (code: string) => Promise<void>;
    visible: boolean;
    onOpen: () => void;
    onClose: () => void;
}) => JSX.Element;
