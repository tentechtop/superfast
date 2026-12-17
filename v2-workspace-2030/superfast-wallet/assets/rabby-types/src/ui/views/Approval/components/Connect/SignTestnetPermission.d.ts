/// <reference types="react" />
import { SIGN_PERMISSION_TYPES } from '@/constant';
interface SignTestnetPermissionProps {
    value?: SIGN_PERMISSION_TYPES;
    onChange?: (value: SIGN_PERMISSION_TYPES) => void;
}
export declare const SignTestnetPermission: ({ value: _value, onChange, }: SignTestnetPermissionProps) => JSX.Element | null;
export {};
