import { assertSuperfastServiceAllowed } from '@/utils/superfastBuild';
import { getOpenInDesktopPolicy } from '@/background/controller/provider/openInDesktopPolicy';
import {
  shouldReportUserBehaviorData,
  updateUserDataTrackingCache,
} from '@/utils/user-data-tracking';
import fs from 'fs';
import path from 'path';

jest.mock('webextension-polyfill', () => ({
  storage: { local: { get: jest.fn() } },
}));

describe('superfast fork boundaries', () => {
  const original = process.env.SUPERFAST_BUILD;
  beforeEach(() => {
    process.env.SUPERFAST_BUILD = 'true';
  });
  test('upstream sites have no privileged fork desktop/account-switch entry', () => {
    for (const origin of [
      'https://go.rabby.io',
      'https://debank.com',
      'https://www.debank.com',
    ]) {
      expect(getOpenInDesktopPolicy(origin, 0)).toBeNull();
      expect(getOpenInDesktopPolicy(origin, 1)).toBeNull();
    }
  });
  afterAll(() => {
    if (original === undefined) delete process.env.SUPERFAST_BUILD;
    else process.env.SUPERFAST_BUILD = original;
  });
  test.each([
    'https://api.rabby.io/v1/user',
    'https://debank.com',
    'https://static.debank.com/a',
  ])('rejects upstream backend %s', (url) => {
    expect(() => assertSuperfastServiceAllowed(url)).toThrow('unavailable');
  });
  test.each([
    'http://127.0.0.1:8545',
    'https://node.example/rpc',
    'https://notdebank.com/rpc',
  ])('does not replace user RPC %s', (url) => {
    expect(() => assertSuperfastServiceAllowed(url)).not.toThrow();
  });
  test('upstream opt-in state cannot enable fork telemetry', async () => {
    updateUserDataTrackingCache({ userDataTrackingOptOut: false });
    await expect(shouldReportUserBehaviorData()).resolves.toBe(false);
  });
  test('provider preserves internal RPC methods but isolates public discovery and transport', () => {
    const brand = require('../../build/superfast-provider-loader.cjs');
    const originalSource = fs.readFileSync(
      require.resolve('@rabby-wallet/page-provider'),
      'utf8'
    );
    const result = brand(originalSource);
    expect(result).toContain('name: "superfast Wallet"');
    expect(result).toContain('rdns: "local.superfast.wallet"');
    expect(result).toContain('Object.defineProperty(window, "superfast",');
    expect(result).not.toContain('"io.rabby"');
    expect(result).not.toContain('rabby-page-provider');
    expect(result).not.toContain('rabby-content-script');
    expect(result).not.toContain('isRabby');
    for (const method of [
      'rabby:getProviderConfig',
      'rabby:resetProvider',
      'rabby:providerChanged',
    ]) {
      expect(result).toContain(method);
    }
    const bridge = fs.readFileSync(
      path.join(__dirname, '../../src/content-script/index.ts'),
      'utf8'
    );
    expect(bridge).toContain("name: 'superfast-content-script'");
    expect(bridge).toContain("target: 'superfast-page-provider'");
    expect(() => brand('new unknown provider')).toThrow('Provider changed');
  });
});
