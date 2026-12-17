package com.superfast.walletcustody;

import android.hardware.biometrics.BiometricPrompt;
import android.os.SystemClock;
import javax.crypto.Cipher;

/** Native-only, per-operation authenticated wrapping. No secret or generic sign bridge. */
final class AndroidVaultAead {
  private final BiometricPrompt.CryptoObject cryptoObject;
  private final VaultAeadOperation operation;

  AndroidVaultAead(BiometricPrompt.CryptoObject cryptoObject, byte[] aad, byte[] input,
      boolean decrypt, long ttlMillis) throws VaultAeadOperation.Failure {
    this.cryptoObject = cryptoObject;
    operation = new VaultAeadOperation(cryptoObject.getCipher(), aad, input, decrypt,
        SystemClock::elapsedRealtime, ttlMillis);
  }

  BiometricPrompt.CryptoObject cryptoObject() {
    return cryptoObject;
  }

  byte[] complete(BiometricPrompt.AuthenticationResult result) throws VaultAeadOperation.Failure {
    Cipher authenticated = null;
    if (result != null) {
      BiometricPrompt.CryptoObject returned = result.getCryptoObject();
      if (returned != null) {
        authenticated = returned.getCipher();
      }
    }
    return operation.complete(authenticated);
  }

  void cancel() {
    operation.cancel();
  }

  byte[] completeBound(BiometricPrompt.AuthenticationResult result, byte[] aad, byte[] input)
      throws VaultAeadOperation.Failure {
    Cipher authenticated = result == null || result.getCryptoObject() != cryptoObject
        ? null : result.getCryptoObject().getCipher();
    return operation.completeBound(authenticated, aad, input);
  }
}
