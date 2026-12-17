/// <reference types="react" />
import { BasicSafeInfo } from '@rabby-wallet/gnosis-sdk';
interface SafeNonceSelectorProps {
    value?: string;
    onChange?(value: string): void;
    isReady?: boolean;
    chainId: number;
    safeInfo?: BasicSafeInfo | null;
    disabled?: boolean;
}
export declare const SafeNonceSelector: ({ value, onChange, isReady, chainId, safeInfo, disabled, }: SafeNonceSelectorProps) => JSX.Element;
export {};
