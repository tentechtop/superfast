import {
  getTransactionControllerHooks,
  TransactionControllerHookRequest,
} from '.';
import { verifyTransactionNetwork } from '../../superfast/transactionGuard';
import { getTransactionById } from '..';

jest.mock('../../../constants/superfast', () => ({ SUPERFAST_BUILD: true }));
jest.mock('../../superfast/transactionGuard', () => ({
  ...jest.requireActual('../../superfast/transactionGuard'),
  verifyTransactionNetwork: jest.fn(),
}));
jest.mock('../../../store', () => ({ store: { dispatch: jest.fn() } }));
jest.mock('..');
jest.mock('../../smart-transactions/smart-publish-hook');
jest.mock('../account-supports-7702');
jest.mock('../sentinel-api');
jest.mock('./delegation-7702-publish');

it('refuses superfast signing, single broadcast and batch broadcast in the development preview', async () => {
  jest.mocked(verifyTransactionNetwork).mockResolvedValue(true);
  const call = jest.fn();
  const meta = { id: 'tx-1', chainId: '0x3', networkClientId: 'network' };
  jest.mocked(getTransactionById).mockReturnValue(meta as never);
  const hooks = getTransactionControllerHooks({
    initMessenger: { call },
    getState: () => ({}),
    getTransactionController: () => ({}),
  } as unknown as TransactionControllerHookRequest);

  await expect(
    hooks.beforeSign?.({ transactionMeta: meta as never }),
  ).rejects.toThrow('not yet enabled');
  await expect(hooks.beforePublish?.(meta as never)).rejects.toThrow(
    'not yet enabled',
  );
  await expect(hooks.publish?.(meta as never)).rejects.toThrow(
    'not yet enabled',
  );
  await expect(
    hooks.publishBatch?.({ transactions: [{ id: 'tx-1' }] } as never),
  ).rejects.toThrow('not yet enabled');
  jest.mocked(verifyTransactionNetwork).mockResolvedValue(false);
  await expect(
    hooks.beforeSign?.({ transactionMeta: meta as never }),
  ).rejects.toThrow('not yet enabled');
  expect(call).not.toHaveBeenCalled();
});
