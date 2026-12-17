/// <reference types="react" />
type DeleteModalProps = {
    visible: boolean;
    onClose(): void;
    onSubmit(deleteSeedPhrase: boolean): void;
    emptyAddress: boolean;
};
export declare const SeedPhraseDeleteModal: ({ visible, onClose, onSubmit, emptyAddress, }: DeleteModalProps) => JSX.Element;
export {};
