import React from 'react';
declare function WordsMatrix({ className, rowCount, words, focusable, focusingIndex, onFocusWord, errorIndexes, closable, onCloseWord, }: React.PropsWithChildren<{
    className?: string;
    rowCount?: number;
    words?: string[];
    errorIndexes?: number[];
    focusable?: boolean;
    focusingIndex?: number;
    onFocusWord?: (_: {
        word: string;
        index: number;
    }) => any;
    closable?: boolean;
    onCloseWord?: (_: {
        word: string;
        index: number;
    }) => any;
}>): JSX.Element;
declare namespace WordsMatrix {
    var MnemonicsInputs: typeof import("./MnemonicsInputs").default;
}
export default WordsMatrix;
