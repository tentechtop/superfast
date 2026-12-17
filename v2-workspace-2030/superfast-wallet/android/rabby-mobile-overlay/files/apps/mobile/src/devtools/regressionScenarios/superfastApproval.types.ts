import type { Tx } from '@rabby-wallet/rabby-api/dist/types';

export type SuperfastApprovalBoundary = {
  ready: boolean;
  chainId: number;
  accountAddress: string;
  transaction: Tx;
  submit: () => Promise<void>;
};
