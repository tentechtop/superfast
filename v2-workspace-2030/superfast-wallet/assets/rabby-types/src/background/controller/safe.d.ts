import { SafeTransactionDataPartial } from '@safe-global/types-kit';
export declare const validateConfirmation: (txHash: string, signature: string, ownerAddress: string, type: string, version: string, safeAddress: string, tx: SafeTransactionDataPartial, networkId: number, owners: string[]) => boolean;
