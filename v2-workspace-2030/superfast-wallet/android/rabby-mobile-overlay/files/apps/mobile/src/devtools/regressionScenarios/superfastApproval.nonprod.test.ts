import { renderHook } from '@testing-library/react-native';
import { useSuperfastApproval } from './superfastApproval.nonprod';
import type { SuperfastApprovalBoundary } from './superfastApproval.types';

const params = {
  broadcast: 'true',
  chain: 'custom_1793117453158',
  localCosmosChainId: 'superfast-local-1793117453158',
  localRpc: 'http://127.0.0.1:19000',
  localRest: 'http://127.0.0.1:19001',
  localComet: 'http://127.0.0.1:19002',
  amount: '0.000000000000000001',
  fromAddress: '0x1111111111111111111111111111111111111111',
  toAddress: '0x2222222222222222222222222222222222222222',
};
let mockScenario: {
  active: boolean;
  scenario: string;
  params: Record<string, string>;
  claimOnce: jest.Mock;
  report: jest.Mock;
};
jest.mock('@/devtools/regressionScenarios/react', () => ({
  useRegressionScenarioRuntime: () => mockScenario,
}));
function boundary(): SuperfastApprovalBoundary {
  return {
    ready: true,
    chainId: 1793117453158,
    accountAddress: params.fromAddress,
    transaction: {
      chainId: 1793117453158,
      from: params.fromAddress,
      to: params.toAddress,
      value: '0x1',
      data: '0x',
      gas: '0x5208',
      nonce: '0x0',
    },
    submit: jest.fn().mockResolvedValue(undefined),
  };
}
beforeEach(() => {
  const claims = new Set();
  mockScenario = {
    active: true,
    scenario: 'send-transfer',
    params: { ...params },
    report: jest.fn(),
    claimOnce: jest.fn(key => !claims.has(key) && !!claims.add(key)),
  };
});
it('invokes the supplied production handler once for the explicitly bound local transaction', () => {
  const input = boundary();
  const result = renderHook(({ value }) => useSuperfastApproval(value), {
    initialProps: { value: input },
  });
  result.rerender({ value: { ...input } });
  expect(input.submit).toHaveBeenCalledTimes(1);
});
it.each([
  'inactive',
  'wrong-scenario',
  'no-broadcast',
  'not-ready',
  'wrong-chain',
  'wrong-sender',
  'wrong-recipient',
  'wrong-value',
  'contract-call',
])('does not authorize %s', state => {
  const input = boundary();
  if (state === 'inactive') mockScenario.active = false;
  if (state === 'wrong-scenario') mockScenario.scenario = 'wallet-create';
  if (state === 'no-broadcast') mockScenario.params.broadcast = 'false';
  if (state === 'not-ready') input.ready = false;
  if (state === 'wrong-chain') input.chainId = 1;
  if (state === 'wrong-sender') input.accountAddress = params.toAddress;
  if (state === 'wrong-recipient') input.transaction.to = params.fromAddress;
  if (state === 'wrong-value') input.transaction.value = '0x2';
  if (state === 'contract-call') input.transaction.data = '0x1234';
  renderHook(() => useSuperfastApproval(input));
  expect(input.submit).not.toHaveBeenCalled();
  expect(mockScenario.claimOnce).not.toHaveBeenCalled();
});
