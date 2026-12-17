/// <reference types="react" />
import { Account } from 'background/service/preference';
interface ApprovalParams {
    address: string;
    chainId?: number;
    isGnosis?: boolean;
    data?: string[];
    account?: Account;
    $ctx?: any;
    extra?: Record<string, any>;
    type: string;
    safeMessage?: {
        safeMessageHash: string;
        safeAddress: string;
        message: string;
        chainId: number;
    };
}
export declare const PrivatekeyWaiting: ({ params }: {
    params: ApprovalParams;
}) => JSX.Element | null;
export {};
