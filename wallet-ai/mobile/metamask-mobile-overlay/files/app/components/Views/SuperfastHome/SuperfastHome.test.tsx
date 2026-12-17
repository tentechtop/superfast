import React from 'react';
import { Alert, AppState, AppStateStatus } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import SuperfastHome from './index';
import { loadSuperfastProfile } from '../../../util/superfast/profileStorage';
import { readCosmosOverview } from '../../../util/superfast/cosmos';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import Routes from '../../../constants/navigation/Routes';

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
let mockAddress = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
let mockRpcUrl = 'https://example.com';
let mockAccountName = '测试钱包';
jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
  useDispatch: () => mockDispatch,
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({ style: () => ({ flex: 1 }) }),
}));
jest.mock('../../../selectors/accountsController', () => ({
  selectSelectedInternalAccount: () => ({
    id: mockAddress,
    address: mockAddress,
    metadata: { name: mockAccountName },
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
jest.mock('../../../util/superfast/cosmos', () => ({
  readCosmosOverview: jest.fn(),
}));

const profile = {
  chainId: '0x3',
  cosmosChainId: 'superfast-3',
  rpcUrl: 'https://example.com',
  cosmosRestUrl: 'https://rest.example.com',
  cometRpcUrl: 'https://comet.example.com',
};
const overview = {
  address: 'superfast17w0adeg64ky0daxwd2ugyuneellmjgnxgwvln6',
  available: '2.000000000000000001',
  staked: '1',
  unbonding: '0',
  rewards: '0.5',
  unbondingTime: '604800s',
  entries: [],
};

describe('SuperfastHome', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddress = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
    mockRpcUrl = 'https://example.com';
    mockAccountName = '测试钱包';
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    jest.mocked(loadSuperfastProfile).mockResolvedValue(profile);
    jest.mocked(readCosmosOverview).mockResolvedValue(overview);
  });

  it('allows switching between light and dark wallet themes', async () => {
    const screen = render(<SuperfastHome />);

    fireEvent.press(screen.getByText('我的'));
    fireEvent.press(screen.getByLabelText('深色主题'));

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'SET_APP_THEME',
      payload: { theme: 'dark' },
    });
  });

  it('shows a wallet name when the account name is blank', async () => {
    mockAccountName = '  ';
    const screen = render(<SuperfastHome />);
    await waitFor(() => expect(readCosmosOverview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('节点身份一致')).toBeTruthy());
    fireEvent.press(screen.getByText('我的'));
    expect(screen.getByText('我的钱包')).toBeTruthy();
  });

  it('opens the upstream network selector when no superfast profile is configured', async () => {
    jest.mocked(loadSuperfastProfile).mockResolvedValue(undefined);
    const screen = render(<SuperfastHome />);
    await waitFor(() => expect(screen.getByText('未配置网络')).toBeTruthy());
    fireEvent.press(screen.getByText('未配置网络'));
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.NETWORK_SELECTOR,
    });
  });

  it('shows queried values and both public receiving representations', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert');
    const screen = render(<SuperfastHome />);
    await waitFor(() =>
      expect(
        screen.getAllByText('2.000000000000000001').length,
      ).toBeGreaterThan(0),
    );
    fireEvent.press(screen.getByText('收款'));
    expect(alertSpy).toHaveBeenCalledWith(
      '收款地址',
      expect.stringContaining(overview.address),
      expect.any(Array),
    );
  });

  it('does not fetch or invent zero balances while offline', async () => {
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    const screen = render(<SuperfastHome />);
    await waitFor(() => expect(screen.getByText('网络不可用')).toBeTruthy());
    expect(readCosmosOverview).not.toHaveBeenCalled();
    expect(screen.queryByText('0 SFAST')).toBeNull();
  });

  it('allows an explicitly configured USB loopback profile while offline', async () => {
    mockRpcUrl = 'http://127.0.0.1:18545';
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    jest.mocked(loadSuperfastProfile).mockResolvedValue({
      ...profile,
      rpcUrl: mockRpcUrl,
      cosmosRestUrl: 'http://127.0.0.1:11317',
      cometRpcUrl: 'http://127.0.0.1:26657',
    });
    const screen = render(<SuperfastHome />);
    await waitFor(() =>
      expect(
        screen.getAllByText('2.000000000000000001').length,
      ).toBeGreaterThan(0),
    );
    expect(readCosmosOverview).toHaveBeenCalledTimes(1);
  });

  it('does not show a late result from the previous account', async () => {
    let resolveOld: (value: typeof overview) => void = () => undefined;
    jest
      .mocked(readCosmosOverview)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockResolvedValueOnce({ ...overview, available: '7' });
    const screen = render(<SuperfastHome />);
    await waitFor(() => expect(readCosmosOverview).toHaveBeenCalledTimes(1));
    mockAddress = '0x0000000000000000000000000000000000000001';
    screen.rerender(<SuperfastHome />);
    await waitFor(() =>
      expect(screen.getAllByText('7').length).toBeGreaterThan(0),
    );
    resolveOld(overview);
    await waitFor(() =>
      expect(screen.queryByText('2.000000000000000001')).toBeNull(),
    );
  });

  it('hides old balances on background and waits for a fresh query on return', async () => {
    const listenerSpy = jest.spyOn(AppState, 'addEventListener');
    jest
      .mocked(readCosmosOverview)
      .mockResolvedValueOnce(overview)
      .mockReturnValueOnce(new Promise(() => undefined));
    const screen = render(<SuperfastHome />);
    await waitFor(() =>
      expect(
        screen.getAllByText('2.000000000000000001').length,
      ).toBeGreaterThan(0),
    );
    const listener = listenerSpy.mock.calls.find(
      ([event]) => event === 'change',
    )?.[1] as (state: AppStateStatus) => void;
    act(() => listener('background'));
    expect(screen.queryByText('2.000000000000000001')).toBeNull();
    expect(screen.queryByText('节点身份一致')).toBeNull();
    act(() => listener('active'));
    await waitFor(() => expect(readCosmosOverview).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('2.000000000000000001')).toBeNull();
    listenerSpy.mockRestore();
  });

  it('refreshes the current account from the header without clearing the last snapshot', async () => {
    jest
      .mocked(readCosmosOverview)
      .mockResolvedValueOnce(overview)
      .mockResolvedValueOnce({ ...overview, available: '7' });
    const screen = render(<SuperfastHome />);
    await waitFor(() =>
      expect(
        screen.getAllByText('2.000000000000000001').length,
      ).toBeGreaterThan(0),
    );
    fireEvent.press(screen.getByLabelText('刷新余额'));
    expect(screen.getAllByText('2.000000000000000001').length).toBeGreaterThan(
      0,
    );
    await waitFor(() =>
      expect(screen.getAllByText('7').length).toBeGreaterThan(0),
    );
    expect(readCosmosOverview).toHaveBeenCalledTimes(2);
  });
});
