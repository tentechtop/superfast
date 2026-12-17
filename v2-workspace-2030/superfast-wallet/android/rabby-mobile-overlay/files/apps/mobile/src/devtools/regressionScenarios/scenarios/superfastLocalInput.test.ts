import { readSuperfastLocalInput } from './superfastLocalInput';

const base = {
  localCosmosChainId: 'superfast-local-1793117453158',
  chain: 'custom_1793117453158',
  localRpc: 'http://127.0.0.1:19000',
  localRest: 'http://127.0.0.1:19001',
  localComet: 'http://127.0.0.1:19002',
  fromAddress: '0x1111111111111111111111111111111111111111',
  toAddress: '0x2222222222222222222222222222222222222222',
  amount: '1.000000000000000001',
};
it('keeps both one-asfast and fractional SFAST amounts exact', () => {
  expect(readSuperfastLocalInput(base).raw.toString()).toBe(
    '1000000000000000001',
  );
  expect(
    readSuperfastLocalInput({
      ...base,
      amount: '0.000000000000000001',
    }).raw.toString(),
  ).toBe('1');
});
it.each([
  '0',
  '1e-18',
  '-1',
  '0.0000000000000000001',
  '2.000000000000000001',
  '10',
  '01',
])('rejects invalid or unbounded amount %s', amount => {
  expect(() => readSuperfastLocalInput({ ...base, amount })).toThrow();
});
it.each([
  'http://example.com:19000',
  'https://127.0.0.1:19000',
  'http://127.0.0.1:65536',
  'http://127.0.0.1:19000/path',
  'http://127.0.0.1:19000?secret=1',
  'http://192.168.1.1:19000',
])('rejects a non USB-loopback endpoint %s', localRpc => {
  expect(() => readSuperfastLocalInput({ ...base, localRpc })).toThrow();
});
it('rejects mismatched chain IDs, a public chain name, and system recipients', () => {
  expect(() =>
    readSuperfastLocalInput({ ...base, chain: 'custom_1' }),
  ).toThrow();
  expect(() =>
    readSuperfastLocalInput({
      ...base,
      localCosmosChainId: 'superfast-1793117453158',
    }),
  ).toThrow();
  expect(() =>
    readSuperfastLocalInput({
      ...base,
      toAddress: '0x0000000000000000000000000000000000000800',
    }),
  ).toThrow();
});
