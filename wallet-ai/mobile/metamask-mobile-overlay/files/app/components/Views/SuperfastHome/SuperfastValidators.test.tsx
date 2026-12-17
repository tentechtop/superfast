import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import SuperfastValidators from './SuperfastValidators';
import { loadSuperfastProfile } from '../../../util/superfast/profileStorage';
import {
  readOwnCommission,
  readValidators,
} from '../../../util/superfast/validators';
import { useNetworkTier } from '../../../hooks/useNetworkTier';

let mockRpcUrl = 'https://example.com';

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('../../../selectors/accountsController', () => ({
  selectSelectedInternalAccount: () => ({
    id: 'test',
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  }),
}));
jest.mock('../../../selectors/keyringController', () => ({
  selectIsUnlocked: () => true,
}));
jest.mock('../../../selectors/networkController', () => ({
  selectSelectedNetworkClientId: () => 'test-client',
  selectProviderConfig: () => ({
    chainId: '0x3',
    rpcUrl: mockRpcUrl,
    ticker: 'SFAST',
  }),
}));
jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));
jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));
jest.mock('../../../util/theme', () => ({
  useTheme: () => ({ themeAppearance: 'light' }),
}));
jest.mock('../../../util/superfast/profileStorage', () => ({
  loadSuperfastProfile: jest.fn(),
}));
jest.mock('../../../util/superfast/validators', () => ({
  readValidators: jest.fn(),
  readOwnCommission: jest.fn(),
}));
jest.mock('../../../util/superfast/network', () => ({
  ...jest.requireActual('../../../util/superfast/network'),
  verifySuperfastNetwork: jest.fn(),
}));

const profile = {
  chainId: '0x3',
  cosmosChainId: 'superfast-3',
  rpcUrl: 'https://example.com',
  cosmosRestUrl: 'https://rest.example.com',
  cometRpcUrl: 'https://comet.example.com',
};
const validator = {
  address: 'superfastvaloper17w0adeg64ky0daxwd2ugyuneellmjgnxzw3cgd',
  moniker: 'Example',
  status: 'BOND_STATUS_BONDED' as const,
  jailed: false,
  tokens: '42',
  commissionPercent: '10',
};

describe('SuperfastValidators', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockRpcUrl = 'https://example.com';
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    jest.mocked(loadSuperfastProfile).mockResolvedValue(profile);
    jest.mocked(readValidators).mockResolvedValue([validator]);
    jest.mocked(readOwnCommission).mockResolvedValue('1.25');
  });
  afterEach(() => {
    act(() => jest.runOnlyPendingTimers());
    jest.useRealTimers();
  });

  it('shows queried validators and the selected operator commission', async () => {
    const screen = render(<SuperfastValidators />);
    await waitFor(() => expect(screen.getByText('Example')).toBeTruthy());
    expect(screen.getByText('当前可领取佣金')).toBeTruthy();
    expect(readOwnCommission).toHaveBeenCalledTimes(1);
  });

  it('shows an error instead of zero when the commission query fails', async () => {
    jest.mocked(readOwnCommission).mockRejectedValue(new Error('offline'));
    const screen = render(<SuperfastValidators />);
    await waitFor(() => expect(screen.getByText('佣金查询失败')).toBeTruthy());
    expect(screen.getByText('Example')).toBeTruthy();
  });

  it('does not query validators while offline', async () => {
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    const screen = render(<SuperfastValidators />);
    await waitFor(() =>
      expect(screen.getAllByText('网络不可用').length).toBeGreaterThan(0),
    );
    expect(readValidators).not.toHaveBeenCalled();
  });

  it('allows the user-configured local forwarding profile without Internet', async () => {
    mockRpcUrl = 'http://127.0.0.1:18545';
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    jest.mocked(loadSuperfastProfile).mockResolvedValue({
      ...profile,
      rpcUrl: mockRpcUrl,
      cosmosRestUrl: 'http://127.0.0.1:11317',
      cometRpcUrl: 'http://127.0.0.1:26657',
    });
    const screen = render(<SuperfastValidators />);
    await waitFor(() => expect(screen.getByText('Example')).toBeTruthy());
    expect(readValidators).toHaveBeenCalledTimes(1);
  });

  it('refreshes the validator list without clearing the last snapshot', async () => {
    jest
      .mocked(readValidators)
      .mockResolvedValueOnce([validator])
      .mockResolvedValueOnce([{ ...validator, tokens: '84' }]);
    const screen = render(<SuperfastValidators />);
    await waitFor(() => expect(screen.getByText('Example')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('刷新验证者'));
    await waitFor(() =>
      expect(screen.getByText(/质押.*42.*SFAST/u)).toBeTruthy(),
    );
    await waitFor(() =>
      expect(screen.getByText(/质押.*84.*SFAST/u)).toBeTruthy(),
    );
    expect(readValidators).toHaveBeenCalledTimes(2);
  });
});
