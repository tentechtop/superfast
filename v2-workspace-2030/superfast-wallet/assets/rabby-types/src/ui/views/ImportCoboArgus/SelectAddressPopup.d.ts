import React from 'react';
export interface Props {
    address: string;
    onConfirm: () => void;
    onCancel: () => void;
    visible: boolean;
}
export declare const SelectAddressPopup: React.FC<Props>;
