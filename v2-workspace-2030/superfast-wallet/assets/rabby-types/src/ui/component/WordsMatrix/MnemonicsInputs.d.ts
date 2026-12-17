import React from 'react';
import './MnemonicsInputs.less';
declare function MnemonicsInputs({ newUserImport, className, rowCount, value, onInputTextsChange, onChange, errMsgs, errorIndexes, onPassphrase, isSlip39, onSlip39Change, slip39GroupNumber, setSlip39GroupNumber, ...props }: React.PropsWithChildren<{
    newUserImport?: boolean;
    className?: string;
    rowCount?: number;
    value?: string;
    onInputTextsChange?: (payload: {
        words: string[];
        text: string;
        mnemonicsCount: number;
    }) => any;
    onChange?: (value: string) => any;
    errMsgs?: string[];
    errorIndexes?: number[];
    onPassphrase?: (val: boolean) => any;
    isSlip39: boolean;
    onSlip39Change: React.Dispatch<React.SetStateAction<boolean>>;
    slip39GroupNumber: number;
    setSlip39GroupNumber: React.Dispatch<React.SetStateAction<number>>;
}>): JSX.Element;
export declare const SLIP39MnemonicsInputs: ({ onChange, groupNumber: number, error, sli39values, onSli39valuesChange, errorIndexes, }: {
    error?: boolean | undefined;
    onChange?: ((value: string) => any) | undefined;
    groupNumber?: number | undefined;
    sli39values: string[];
    onSli39valuesChange: React.Dispatch<React.SetStateAction<string[]>>;
    errorIndexes: number[];
}) => JSX.Element;
export default MnemonicsInputs;
