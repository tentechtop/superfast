import React from 'react';
/**
 * @description extract last typing word from mnemonics, search
 * mnemonics in dictionary using typing word as search prefix
 * @returns
 */
export default function useTypingMnemonics({ onSetCurrentHints, onAppendLastMnemonicsPart, }?: {
    onSetCurrentHints?: (words: string[]) => void;
    onAppendLastMnemonicsPart?: (word: string, words: string) => void;
}): {
    currentHints: string[];
    setMnemonics: React.Dispatch<React.SetStateAction<string | null>>;
    setLastMnemonicsPart: (word: any) => string;
    isLastTypingWordFull: boolean;
    inputRef: React.MutableRefObject<HTMLTextAreaElement | null>;
};
