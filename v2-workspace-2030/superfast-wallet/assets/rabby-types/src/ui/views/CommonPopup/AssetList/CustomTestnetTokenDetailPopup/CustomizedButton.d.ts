import React from 'react';
export interface Props {
    selected?: boolean;
    onOpen(): void;
    onClose(): void;
}
export declare const CustomizedButton: React.FC<Props>;
