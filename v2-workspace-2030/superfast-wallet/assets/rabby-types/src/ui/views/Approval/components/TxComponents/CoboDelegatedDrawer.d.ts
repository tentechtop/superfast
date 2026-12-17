/// <reference types="react" />
import { Account } from 'background/service/preference';
interface CoboDelegatedDrawerProps {
    owners: string[];
    onCancel(): void;
    onConfirm(account: Account, isNew?: boolean): Promise<void>;
    networkId: string;
}
export declare const CoboDelegatedDrawer: ({ owners, onCancel, onConfirm, networkId, }: CoboDelegatedDrawerProps) => JSX.Element;
export {};
