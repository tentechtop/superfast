import { KEYRING_CLASS } from '@/constant';
export declare const useHDWalletUnlockAndRedirect: (type: (typeof KEYRING_CLASS.HARDWARE)[keyof typeof KEYRING_CLASS.HARDWARE]) => () => Promise<void>;
