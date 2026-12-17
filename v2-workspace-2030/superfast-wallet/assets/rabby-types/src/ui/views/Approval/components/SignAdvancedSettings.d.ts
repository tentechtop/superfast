/// <reference types="react" />
import BigNumber from 'bignumber.js';
export interface GasSelectorResponse {
    gasLimit: number;
    nonce: number;
}
interface GasSelectorProps {
    gasLimit: string | undefined;
    onChange(gas: GasSelectorResponse): void;
    isReady: boolean;
    recommendGasLimit: number | string | BigNumber;
    recommendNonce: number | string | BigNumber;
    nonce: string;
    disableNonce: boolean;
    disabled?: boolean;
    manuallyChangeGasLimit: boolean;
}
export declare const SignAdvancedSettings: ({ gasLimit, onChange, isReady, recommendGasLimit, recommendNonce, nonce, disableNonce, disabled, manuallyChangeGasLimit, }: GasSelectorProps) => JSX.Element;
export {};
