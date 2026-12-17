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
    safeMessage?: {
        safeMessageHash: string;
        safeAddress: string;
        message: string;
        chainId: number;
    };
}
declare const LedgerHardwareWaiting: ({ params }: {
    params: ApprovalParams;
}) => JSX.Element;
export default LedgerHardwareWaiting;
