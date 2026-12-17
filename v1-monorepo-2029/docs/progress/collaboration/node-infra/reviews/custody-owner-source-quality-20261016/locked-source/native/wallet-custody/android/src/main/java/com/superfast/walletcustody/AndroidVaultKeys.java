package com.superfast.walletcustody;

import android.app.KeyguardManager;
import android.content.Context;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

/** Internal system wrapping-key candidate; not a wallet or an authorization API. */
final class AndroidVaultKeys {
  private static final Object LOCK = new Object();
  private static final String STORE = "AndroidKeyStore";
  private static final String ALIAS_PREFIX = "superfast.wallet.custody.v1.";
  private static final String TRANSFORMATION = "AES/GCM/NoPadding";
  private static final int PURPOSES = KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT;
  private static final int AUTH_TYPES =
      KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL;
  private final Context context;

  enum Code {
    WALLET_ID,
    NULL_CONTEXT,
    UNSUPPORTED_API,
    DEVICE_LOCK_REQUIRED,
    KEY_EXISTS,
    KEY_MISSING,
    KEY_POLICY,
    KEY_INVALIDATED,
    KEYSTORE_UNAVAILABLE,
    NONCE,
    CIPHER_UNAVAILABLE
  }

  static final class Failure extends Exception {
    private static final long serialVersionUID = 1L;
    private final Code code;

    private Failure(Code code) {
      super(code.name(), null);
      this.code = code;
    }

    Code code() {
      return code;
    }
  }

  /** Immutable public observations; none of these facts grants permission. */
  static final class KeyFacts {
    final String alias;
    final String algorithm;
    final int keySizeBits;
    final int origin;
    final int purposes;
    final String blockMode;
    final String encryptionPadding;
    final boolean userAuthenticationRequired;
    final int userAuthenticationValidityDurationSeconds;
    final int userAuthenticationType;
    final boolean insideSecureHardware;
    final boolean userAuthenticationEnforcedBySecureHardware;
    final boolean securityLevelAvailable;
    final int securityLevel;
    final String securityLevelName;

    @SuppressWarnings("deprecation")
    private KeyFacts(String algorithm, KeyInfo info) {
      alias = info.getKeystoreAlias();
      this.algorithm = algorithm;
      keySizeBits = info.getKeySize();
      origin = info.getOrigin();
      purposes = info.getPurposes();
      blockMode = info.getBlockModes()[0];
      encryptionPadding = info.getEncryptionPaddings()[0];
      userAuthenticationRequired = info.isUserAuthenticationRequired();
      userAuthenticationValidityDurationSeconds =
          info.getUserAuthenticationValidityDurationSeconds();
      userAuthenticationType = info.getUserAuthenticationType();
      insideSecureHardware = info.isInsideSecureHardware();
      userAuthenticationEnforcedBySecureHardware =
          info.isUserAuthenticationRequirementEnforcedBySecureHardware();
      securityLevelAvailable = Build.VERSION.SDK_INT >= 31;
      securityLevel =
          securityLevelAvailable ? info.getSecurityLevel() : KeyProperties.SECURITY_LEVEL_UNKNOWN;
      securityLevelName = levelName(securityLevel);
    }
  }

  static final class KeyHandle {
    private final AndroidVaultKeys owner;
    private final String alias;

    private KeyHandle(AndroidVaultKeys owner, String alias) {
      this.owner = owner;
      this.alias = alias;
    }

    KeyFacts facts() throws Failure {
      return owner.inspect(alias);
    }

    PreparedOperation prepareEncrypt() throws Failure {
      return owner.prepare(alias, null, false);
    }

    PreparedOperation prepareDecrypt(byte[] nonce) throws Failure {
      return owner.prepare(alias, nonce, true);
    }
  }

  /** Unauthenticated preparation; bind once before handing the exact object to native auth UI. */
  static final class PreparedOperation {
    private final BiometricPrompt.CryptoObject cryptoObject;
    private final byte[] nonce;
    private final KeyFacts facts;
    private final boolean decrypt;
    private boolean bound;

    private PreparedOperation(Cipher cipher, byte[] nonce, KeyFacts facts, boolean decrypt) {
      cryptoObject = new BiometricPrompt.CryptoObject(cipher);
      this.nonce = nonce.clone();
      this.facts = facts;
      this.decrypt = decrypt;
    }

    BiometricPrompt.CryptoObject cryptoObject() {
      return cryptoObject;
    }

    byte[] nonce() {
      return nonce.clone();
    }

    KeyFacts facts() {
      return facts;
    }

    synchronized AndroidVaultAead bind(byte[] aad, byte[] input, long ttlMillis)
        throws VaultAeadOperation.Failure {
      if (bound) {
        throw new VaultAeadOperation.Failure(VaultAeadOperation.Code.USED);
      }
      // A failed bind must not let a caller reuse a provider nonce or change the input.
      bound = true;
      return new AndroidVaultAead(cryptoObject, aad, input, decrypt, ttlMillis);
    }

    /** Only the native creation worker supplies its owned payload after authentication. */
    synchronized byte[] completeEncryptBound(BiometricPrompt.AuthenticationResult result,
        byte[] aad, byte[] payload) throws VaultAeadOperation.Failure {
      if (bound || decrypt) throw new VaultAeadOperation.Failure(VaultAeadOperation.Code.USED);
      bound = true;
      if (result == null || result.getCryptoObject() != cryptoObject)
        throw new VaultAeadOperation.Failure(VaultAeadOperation.Code.AUTH_CONTEXT);
      // Until this call the preparation contains only a system Cipher and nonce,
      // never a recovery payload. Existing one-attempt AEAD owns/clears worker copies.
      AndroidVaultAead operation = new AndroidVaultAead(cryptoObject, aad, payload, false, 120000);
      return operation.completeBound(result, aad, payload);
    }

    synchronized void cancel() { bound = true; }
  }

  private static final class LoadedKey {
    final SecretKey key;
    final KeyFacts facts;

    LoadedKey(SecretKey key, KeyFacts facts) {
      this.key = key;
      this.facts = facts;
    }
  }

  AndroidVaultKeys(Context context) throws Failure {
    if (context == null) {
      throw new Failure(Code.NULL_CONTEXT);
    }
    this.context = context;
  }

  static String aliasForWallet(byte[] walletId) throws Failure {
    if (walletId == null || walletId.length != 16) {
      throw new Failure(Code.WALLET_ID);
    }
    byte[] owned = walletId.clone();
    int combined = 0;
    for (byte value : owned) {
      combined |= value & 255;
    }
    if (combined == 0) {
      throw new Failure(Code.WALLET_ID);
    }
    char[] hex = new char[32];
    char[] alphabet = "0123456789abcdef".toCharArray();
    for (int i = 0; i < owned.length; ++i) {
      int value = owned[i] & 255;
      hex[i * 2] = alphabet[value >>> 4];
      hex[i * 2 + 1] = alphabet[value & 15];
    }
    return ALIAS_PREFIX + new String(hex);
  }

  boolean deviceSecure() throws Failure {
    synchronized (LOCK) {
      requireApi();
      return readDeviceSecure();
    }
  }

  boolean exists(byte[] walletId) throws Failure {
    String alias = aliasForWallet(walletId);
    synchronized (LOCK) {
      requireApi();
      try {
        return loadStore().containsAlias(alias);
      } catch (GeneralSecurityException | RuntimeException ignored) {
        throw new Failure(Code.KEYSTORE_UNAVAILABLE);
      }
    }
  }

  KeyHandle create(byte[] walletId) throws Failure {
    String alias = aliasForWallet(walletId);
    synchronized (LOCK) {
      requireSecureDevice();
      try {
        if (loadStore().containsAlias(alias)) {
          throw new Failure(Code.KEY_EXISTS);
        }
        KeyGenParameterSpec spec =
            new KeyGenParameterSpec.Builder(alias, PURPOSES)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, AUTH_TYPES)
                .build();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(spec);
        generator.generateKey();
        loadAndValidate(alias);
        return new KeyHandle(this, alias);
      } catch (Failure failure) {
        throw failure;
      } catch (GeneralSecurityException | RuntimeException ignored) {
        throw new Failure(Code.KEYSTORE_UNAVAILABLE);
      }
    }
  }

  KeyHandle open(byte[] walletId) throws Failure {
    String alias = aliasForWallet(walletId);
    synchronized (LOCK) {
      requireSecureDevice();
      loadAndValidate(alias);
      return new KeyHandle(this, alias);
    }
  }

  private KeyFacts inspect(String alias) throws Failure {
    synchronized (LOCK) {
      requireSecureDevice();
      return loadAndValidate(alias).facts;
    }
  }

  private PreparedOperation prepare(String alias, byte[] suppliedNonce, boolean decrypt)
      throws Failure {
    byte[] ownedNonce = null;
    if (decrypt) {
      if (suppliedNonce == null || suppliedNonce.length != 12) {
        throw new Failure(Code.NONCE);
      }
      ownedNonce = suppliedNonce.clone();
    }
    synchronized (LOCK) {
      requireSecureDevice();
      LoadedKey loaded = loadAndValidate(alias);
      try {
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        if (decrypt) {
          cipher.init(Cipher.DECRYPT_MODE, loaded.key, new GCMParameterSpec(128, ownedNonce));
        } else {
          // Provider-generated nonce only; no caller IV or deterministic random source.
          cipher.init(Cipher.ENCRYPT_MODE, loaded.key);
        }
        byte[] actualNonce = cipher.getIV();
        if (actualNonce == null || actualNonce.length != 12
            || (decrypt && !Arrays.equals(actualNonce, ownedNonce))) {
          throw new Failure(Code.CIPHER_UNAVAILABLE);
        }
        return new PreparedOperation(cipher, actualNonce, loaded.facts, decrypt);
      } catch (KeyPermanentlyInvalidatedException ignored) {
        throw new Failure(Code.KEY_INVALIDATED);
      } catch (Failure failure) {
        throw failure;
      } catch (GeneralSecurityException | RuntimeException ignored) {
        throw new Failure(Code.CIPHER_UNAVAILABLE);
      }
    }
  }

  private LoadedKey loadAndValidate(String alias) throws Failure {
    try {
      KeyStore store = loadStore();
      if (!store.containsAlias(alias)) {
        throw new Failure(Code.KEY_MISSING);
      }
      Key key = store.getKey(alias, null);
      if (!(key instanceof SecretKey) || !KeyProperties.KEY_ALGORITHM_AES.equals(key.getAlgorithm())) {
        throw new Failure(Code.KEY_POLICY);
      }
      byte[] encoded = key.getEncoded();
      if (encoded != null) {
        Arrays.fill(encoded, (byte) 0);
        throw new Failure(Code.KEY_POLICY);
      }
      if (key.getFormat() != null) {
        throw new Failure(Code.KEY_POLICY);
      }
      SecretKey secretKey = (SecretKey) key;
      SecretKeyFactory factory = SecretKeyFactory.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
      KeyInfo info = (KeyInfo) factory.getKeySpec(secretKey, KeyInfo.class);
      if (!alias.equals(info.getKeystoreAlias()) || info.getKeySize() != 256
          || info.getOrigin() != KeyProperties.ORIGIN_GENERATED || info.getPurposes() != PURPOSES
          || !exactly(info.getBlockModes(), KeyProperties.BLOCK_MODE_GCM)
          || !exactly(info.getEncryptionPaddings(), KeyProperties.ENCRYPTION_PADDING_NONE)
          || !info.isUserAuthenticationRequired()
          || !perUseDuration(info.getUserAuthenticationValidityDurationSeconds())
          || info.getUserAuthenticationType() != AUTH_TYPES
          || info.isUserAuthenticationValidWhileOnBody()) {
        throw new Failure(Code.KEY_POLICY);
      }
      return new LoadedKey(secretKey, new KeyFacts(key.getAlgorithm(), info));
    } catch (Failure failure) {
      throw failure;
    } catch (GeneralSecurityException | RuntimeException ignored) {
      throw new Failure(Code.KEYSTORE_UNAVAILABLE);
    }
  }

  private static boolean exactly(String[] values, String expected) {
    return values != null && values.length == 1 && expected.equals(values[0]);
  }

  private static boolean perUseDuration(int seconds) {
    // KeyInfo documents -1; current official keystore2 represents this as 0.
    // Both are per-use representations; every positive and other negative value fails.
    return seconds == 0 || seconds == -1;
  }

  private static String levelName(int level) {
    switch (level) {
      case KeyProperties.SECURITY_LEVEL_SOFTWARE:
        return "SOFTWARE";
      case KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT:
        return "TRUSTED_ENVIRONMENT";
      case KeyProperties.SECURITY_LEVEL_STRONGBOX:
        return "STRONGBOX";
      case KeyProperties.SECURITY_LEVEL_UNKNOWN_SECURE:
        return "UNKNOWN_SECURE";
      default:
        return "UNKNOWN";
    }
  }

  private static KeyStore loadStore() throws Failure {
    try {
      KeyStore store = KeyStore.getInstance(STORE);
      store.load(null);
      return store;
    } catch (GeneralSecurityException | IOException | RuntimeException ignored) {
      throw new Failure(Code.KEYSTORE_UNAVAILABLE);
    }
  }

  private static void requireApi() throws Failure {
    if (Build.VERSION.SDK_INT < 30) {
      throw new Failure(Code.UNSUPPORTED_API);
    }
  }

  private void requireSecureDevice() throws Failure {
    requireApi();
    if (!readDeviceSecure()) {
      throw new Failure(Code.DEVICE_LOCK_REQUIRED);
    }
  }

  private boolean readDeviceSecure() throws Failure {
    try {
      Object service = context.getSystemService(Context.KEYGUARD_SERVICE);
      if (!(service instanceof KeyguardManager)) {
        throw new Failure(Code.KEYSTORE_UNAVAILABLE);
      }
      return ((KeyguardManager) service).isDeviceSecure();
    } catch (Failure failure) {
      throw failure;
    } catch (RuntimeException ignored) {
      throw new Failure(Code.KEYSTORE_UNAVAILABLE);
    }
  }
}
