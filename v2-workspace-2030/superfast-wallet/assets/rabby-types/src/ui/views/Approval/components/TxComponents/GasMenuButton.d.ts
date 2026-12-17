import { GasLevel } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
interface Props {
    gasList: GasLevel[];
    selectedGas: GasLevel | null;
    onSelect: (gas: GasLevel) => void;
    onCustom: () => void;
    showCustomGasPrice: boolean;
}
export declare const GasMenuButton: React.FC<Props>;
export {};
