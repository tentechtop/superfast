import { authenticationControllerInit } from './authentication-controller-init';
import { userStorageControllerInit } from './user-storage-controller-init';
import {
  DisabledAuthenticationController,
  DisabledUserStorageController,
} from '../../../../util/superfast/disabledCloud';

jest.mock('../../../../constants/superfast', () => ({ SUPERFAST_BUILD: true }));
jest.mock('../../../../util/superfast/disabledCloud', () => ({
  DisabledAuthenticationController: jest.fn(),
  DisabledUserStorageController: jest.fn(),
}));

describe('superfast cloud initialization', () => {
  beforeEach(() => jest.clearAllMocks());

  it('does not restore an upstream cloud identity session', () => {
    authenticationControllerInit({
      controllerMessenger: {},
      persistedState: { AuthenticationController: { isSignedIn: true } },
      getState: jest.fn(),
    } as never);
    expect(DisabledAuthenticationController).toHaveBeenCalledWith(
      expect.objectContaining({ state: undefined }),
    );
  });

  it('forces all profile sync switches off even if persisted as enabled', () => {
    userStorageControllerInit({
      controllerMessenger: {},
      initMessenger: {},
      persistedState: {
        UserStorageController: {
          isBackupAndSyncEnabled: true,
          isAccountSyncingEnabled: true,
          isContactSyncingEnabled: true,
          isRampsSyncingEnabled: true,
        },
      },
    } as never);
    expect(DisabledUserStorageController).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          isBackupAndSyncEnabled: false,
          isAccountSyncingEnabled: false,
          isContactSyncingEnabled: false,
          isRampsSyncingEnabled: false,
        }),
      }),
    );
  });
});
