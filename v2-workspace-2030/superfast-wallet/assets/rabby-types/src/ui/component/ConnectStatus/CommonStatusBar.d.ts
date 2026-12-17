import React from 'react';
export interface Props {
    className?: string;
    Signal: React.ReactNode;
    Content: React.ReactNode;
    onClickButton: () => void;
    ButtonText: React.ReactNode;
}
export declare const CommonStatusBar: React.FC<Props>;
