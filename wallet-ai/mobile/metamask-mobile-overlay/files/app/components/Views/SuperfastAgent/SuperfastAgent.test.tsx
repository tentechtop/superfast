import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Routes from '../../../constants/navigation/Routes';
import SuperfastAgent from './index';

const mockNavigate = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));

jest.mock('../../../selectors/accountsController', () => ({
  selectSelectedInternalAccount: () => ({
    id: 'test-account',
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    metadata: { name: '测试钱包' },
  }),
}));

jest.mock('../../../selectors/networkController', () => ({
  selectProviderConfig: () => ({
    chainId: '0x3',
    rpcUrl: 'https://example.com',
    ticker: 'SFAST',
  }),
}));

jest.mock('../../../util/theme', () => ({
  useTheme: () => ({ themeAppearance: 'dark' }),
}));

describe('SuperfastAgent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('answers local wallet questions without a network request', () => {
    const screen = render(<SuperfastAgent />);

    fireEvent.press(screen.getByText('我的地址'));

    expect(screen.getByText(/superfast 地址/)).toBeTruthy();
    expect(screen.getByText(/Ethereum 地址/)).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens existing wallet flows from a command suggestion', () => {
    const screen = render(<SuperfastAgent />);

    fireEvent.press(screen.getByText('打开交易记录'));

    expect(mockNavigate).toHaveBeenCalled();
  });

  it('opens network management from a command suggestion', () => {
    const screen = render(<SuperfastAgent />);

    fireEvent.press(screen.getByText('打开网络管理'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SETTINGS_VIEW, {
      screen: Routes.SETTINGS.NETWORKS_MANAGEMENT,
    });
  });
});
