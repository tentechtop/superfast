/// <reference types="react" />
import { BasicSafeInfo, SafeMessage } from '@rabby-wallet/gnosis-sdk';
import { Account } from 'background/service/preference';
interface GnosisDrawerProps {
    safeInfo: BasicSafeInfo;
    onCancel(): void;
    onConfirm(account: Account, isNew?: boolean): Promise<void> | void;
    confirmations?: SafeMessage['confirmations'];
}
declare const GnosisDrawer: ({ safeInfo, onCancel, onConfirm, confirmations, }: GnosisDrawerProps) => JSX.Element;
export default GnosisDrawer;
