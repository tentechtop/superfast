import { Controller as AuthenticationController } from '@metamask/profile-sync-controller/auth';
import { Controller as UserStorageController } from '@metamask/profile-sync-controller/user-storage';

/** The development build has no configured identity or cloud storage service. */
function disabled(): Promise<never> {
  return Promise.reject(
    new Error('Cloud identity and profile sync are disabled in this build.'),
  );
}

/** Overrides are also registered as controller messenger actions by the base constructor. */
export class DisabledAuthenticationController extends AuthenticationController {
  override performSignIn(): ReturnType<
    AuthenticationController['performSignIn']
  > {
    return disabled();
  }
  override getBearerToken(): ReturnType<
    AuthenticationController['getBearerToken']
  > {
    return disabled();
  }
  override getSessionProfile(): ReturnType<
    AuthenticationController['getSessionProfile']
  > {
    return disabled();
  }
  override refreshCanonicalProfileId(): ReturnType<
    AuthenticationController['refreshCanonicalProfileId']
  > {
    return disabled();
  }
  override getUserProfileLineage(): ReturnType<
    AuthenticationController['getUserProfileLineage']
  > {
    return disabled();
  }
  override getCustomerServiceToken(): ReturnType<
    AuthenticationController['getCustomerServiceToken']
  > {
    return disabled();
  }
  override getPartnerIdentityToken(): ReturnType<
    AuthenticationController['getPartnerIdentityToken']
  > {
    return disabled();
  }
  override refreshEnrolledCredentials(): ReturnType<
    AuthenticationController['refreshEnrolledCredentials']
  > {
    return disabled();
  }
  override beginCredentialEnrollment(): ReturnType<
    AuthenticationController['beginCredentialEnrollment']
  > {
    return disabled();
  }
  override completeCredentialEnrollment(): ReturnType<
    AuthenticationController['completeCredentialEnrollment']
  > {
    return disabled();
  }
  override beginCredentialVerification(): ReturnType<
    AuthenticationController['beginCredentialVerification']
  > {
    return disabled();
  }
  override completeCredentialVerification(): ReturnType<
    AuthenticationController['completeCredentialVerification']
  > {
    return disabled();
  }
  override getVerificationToken(): ReturnType<
    AuthenticationController['getVerificationToken']
  > {
    return null;
  }
  override requestProfilePairing(): void {
    /* No cloud profiles in this build. */
  }
  override isSignedIn(): boolean {
    return false;
  }
}

export class DisabledUserStorageController extends UserStorageController {
  override performGetStorage(): ReturnType<
    UserStorageController['performGetStorage']
  > {
    return disabled();
  }
  override performGetStorageAllFeatureEntries(): ReturnType<
    UserStorageController['performGetStorageAllFeatureEntries']
  > {
    return disabled();
  }
  override performSetStorage(): ReturnType<
    UserStorageController['performSetStorage']
  > {
    return disabled();
  }
  override performBatchSetStorage(): ReturnType<
    UserStorageController['performBatchSetStorage']
  > {
    return disabled();
  }
  override performDeleteStorage(): ReturnType<
    UserStorageController['performDeleteStorage']
  > {
    return disabled();
  }
  override performBatchDeleteStorage(): ReturnType<
    UserStorageController['performBatchDeleteStorage']
  > {
    return disabled();
  }
  override performDeleteStorageAllFeatureEntries(): ReturnType<
    UserStorageController['performDeleteStorageAllFeatureEntries']
  > {
    return disabled();
  }
  override getStorageKey(): ReturnType<UserStorageController['getStorageKey']> {
    return disabled();
  }
  override setIsBackupAndSyncFeatureEnabled(): ReturnType<
    UserStorageController['setIsBackupAndSyncFeatureEnabled']
  > {
    return disabled();
  }
  override syncContactsWithUserStorage(): ReturnType<
    UserStorageController['syncContactsWithUserStorage']
  > {
    return disabled();
  }
}
