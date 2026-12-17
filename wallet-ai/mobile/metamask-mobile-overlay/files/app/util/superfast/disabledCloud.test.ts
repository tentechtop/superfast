import {
  DisabledAuthenticationController,
  DisabledUserStorageController,
} from './disabledCloud';
import { ExtendedMessenger } from '../../core/ExtendedMessenger';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';
import { getAuthenticationControllerMessenger } from '../../core/Engine/messengers/identity/authentication-controller-messenger';
import { getUserStorageControllerMessenger } from '../../core/Engine/messengers/identity/user-storage-controller-messenger';
import { Platform } from '@metamask/profile-sync-controller/sdk';

describe('disabled cloud controllers', () => {
  it('rejects cloud authentication and token-producing entry points', async () => {
    const controller = Object.create(
      DisabledAuthenticationController.prototype,
    ) as DisabledAuthenticationController;
    const methods = [
      'performSignIn',
      'getBearerToken',
      'getSessionProfile',
      'refreshCanonicalProfileId',
      'getUserProfileLineage',
      'getCustomerServiceToken',
      'getPartnerIdentityToken',
      'refreshEnrolledCredentials',
      'beginCredentialEnrollment',
      'completeCredentialEnrollment',
      'beginCredentialVerification',
      'completeCredentialVerification',
    ] as const;
    for (const method of methods) {
      const invoke = controller[method] as unknown as () => Promise<unknown>;
      await expect(invoke.call(controller)).rejects.toThrow('disabled');
    }
    expect(controller.isSignedIn()).toBe(false);
    expect(controller.getVerificationToken()).toBeNull();
  });

  it('rejects all cloud storage and backup enablement entry points', async () => {
    const controller = Object.create(
      DisabledUserStorageController.prototype,
    ) as DisabledUserStorageController;
    const methods = [
      'performGetStorage',
      'performGetStorageAllFeatureEntries',
      'performSetStorage',
      'performBatchSetStorage',
      'performDeleteStorage',
      'performBatchDeleteStorage',
      'performDeleteStorageAllFeatureEntries',
      'getStorageKey',
      'setIsBackupAndSyncFeatureEnabled',
      'syncContactsWithUserStorage',
    ] as const;
    for (const method of methods) {
      const invoke = controller[method] as unknown as () => Promise<unknown>;
      await expect(invoke.call(controller)).rejects.toThrow('disabled');
    }
  });

  it('registers the disabled methods with the real controller messengers', async () => {
    const root = new ExtendedMessenger<MockAnyNamespace>({ namespace: MOCK_ANY_NAMESPACE });
    const auth = Object.create(DisabledAuthenticationController.prototype) as DisabledAuthenticationController;
    const storage = Object.create(DisabledUserStorageController.prototype) as DisabledUserStorageController;
    Object.defineProperty(auth, 'name', { value: 'AuthenticationController' });
    Object.defineProperty(storage, 'name', { value: 'UserStorageController' });
    const authMessenger = getAuthenticationControllerMessenger(root);
    const storageMessenger = getUserStorageControllerMessenger(root);
    authMessenger.registerMethodActionHandlers(auth, ['performSignIn', 'getBearerToken']);
    storageMessenger.registerMethodActionHandlers(storage, ['setIsBackupAndSyncFeatureEnabled', 'getStorageKey']);
    await expect(authMessenger.call('AuthenticationController:performSignIn')).rejects.toThrow('disabled');
    await expect(authMessenger.call('AuthenticationController:getBearerToken')).rejects.toThrow('disabled');
    await expect(storageMessenger.call('UserStorageController:setIsBackupAndSyncFeatureEnabled', 'main', true)).rejects.toThrow('disabled');
    await expect(storageMessenger.call('UserStorageController:getStorageKey')).rejects.toThrow('disabled');
  });

  it('constructs the real controllers with synchronization off and binds disabled methods', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const messenger = {
      registerActionHandler: (name: string, handler: (...args: unknown[]) => unknown) => handlers.set(name, handler),
      registerInitialEventPayload: jest.fn(),
      subscribe: jest.fn(),
      publish: jest.fn(),
      call: jest.fn(() => ({ isUnlocked: false })),
      registerMethodActionHandlers: (client: { name: string }, names: string[]) => {
        for (const name of names) {
          const method = (client as unknown as Record<string, unknown>)[name];
          if (typeof method === 'function') handlers.set(`${client.name}:${name}`, method.bind(client));
        }
      },
    };
    const auth = new DisabledAuthenticationController({
      messenger: messenger as never,
      metametrics: { agent: Platform.MOBILE, getMetaMetricsId: async () => '', getAppVersion: () => 'test' },
    });
    const storage = new DisabledUserStorageController({
      messenger: messenger as never,
      state: { isBackupAndSyncEnabled: false, isBackupAndSyncUpdateLoading: false, isAccountSyncingEnabled: false, isContactSyncingEnabled: false, isContactSyncingInProgress: false, isRampsSyncingEnabled: false },
    });
    expect(auth.state.isSignedIn).toBe(false);
    expect(storage.state.isBackupAndSyncEnabled).toBe(false);
    expect(storage.state.isAccountSyncingEnabled).toBe(false);
    const signIn = handlers.get('AuthenticationController:performSignIn');
    const setStorage = handlers.get('UserStorageController:performSetStorage');
    expect(signIn).toBeDefined();
    expect(setStorage).toBeDefined();
    await expect(signIn?.()).rejects.toThrow('disabled');
    await expect(setStorage?.('account.example', 'data')).rejects.toThrow('disabled');
  });
});
