import React from 'react';
import { Account } from '@/background/service/preference';
interface Props {
    showURL: boolean;
    changeShowURL: (active: boolean) => void;
    refreshFun(): void;
    qrcodeURL: string;
    canChangeBridge?: boolean;
    brandName?: string;
    account?: Account;
}
declare const ScanCopyQRCode: React.FC<Props>;
export default ScanCopyQRCode;
