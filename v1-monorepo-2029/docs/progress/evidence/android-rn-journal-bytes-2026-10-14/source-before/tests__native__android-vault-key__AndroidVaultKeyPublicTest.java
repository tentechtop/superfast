package com.superfast.walletcustody;

import android.app.KeyguardManager;
import android.content.Context;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Looper;
import android.os.Process;
import android.security.keystore.KeyProperties;
import android.security.keystore.UserNotAuthenticatedException;
import java.lang.reflect.Method;
import java.security.KeyStore;
import java.security.Provider;
import java.security.Security;
import java.util.Arrays;
import javax.crypto.Cipher;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Isolated shell-UID public-data consumer. Never part of the product APP. */
public final class AndroidVaultKeyPublicTest {
  private static final String MARKER = "SUPERFAST_ANDROID_VAULT_KEY_RESULT:";
  private static final JSONArray CASES = new JSONArray();
  private static final JSONArray ERRORS = new JSONArray();
  private static int passed;
  private static int failed;
  private static int observations;
  private static int notRun;
  private static boolean actualKeyCreated;
  private static boolean actualKeyInfoRead;
  private static boolean sameCipherUnauthenticatedAttempt;
  private static boolean unexpectedUnauthenticatedSuccess;

  private interface Action {
    void run() throws Exception;
  }

  private static JSONObject put(JSONObject value, String key, Object data) {
    try {
      value.put(key, data == null ? JSONObject.NULL : data);
      return value;
    } catch (JSONException impossible) {
      throw new IllegalStateException("PUBLIC_REPORT_ENCODING");
    }
  }

  private static String fixedCode(Exception error) {
    if (error instanceof AndroidVaultKeys.Failure) {
      return ((AndroidVaultKeys.Failure) error).code().name();
    }
    return "UNEXPECTED_EXCEPTION";
  }

  private static void assertion(String id, String expected, Action action) {
    String actual = "OK";
    try {
      action.run();
    } catch (Exception error) {
      actual = fixedCode(error);
    }
    boolean equal = expected.equals(actual);
    if (equal) passed++; else failed++;
    JSONObject item = put(new JSONObject(), "id", id);
    put(item, "kind", "assertion");
    put(item, "status", equal ? "passed" : "failed");
    put(item, "expectedCode", expected);
    put(item, "actualCode", actual);
    CASES.put(item);
    if (!equal) ERRORS.put(put(put(new JSONObject(), "caseID", id), "code", "FIXED_EXPECTATION_MISMATCH"));
  }

  private static void require(String id, boolean condition) {
    if (condition) passed++; else failed++;
    CASES.put(put(put(put(put(new JSONObject(), "id", id), "kind", "assertion"),
        "status", condition ? "passed" : "failed"), "actualCode", condition ? "OK" : "PUBLIC_ASSERTION"));
    if (!condition) ERRORS.put(put(put(new JSONObject(), "caseID", id), "code", "PUBLIC_ASSERTION"));
  }

  private static void observe(String id, String code, JSONObject details) {
    observations++;
    JSONObject item = put(put(put(new JSONObject(), "id", id), "kind", "observation"), "status", "observed");
    put(item, "actualCode", code);
    if (details != null) put(item, "publicFacts", details);
    CASES.put(item);
  }

  private static void notRun(String id, String reason) {
    notRun++;
    CASES.put(put(put(put(put(new JSONObject(), "id", id), "kind", "coverage"), "status", "not_run"), "reason", reason));
  }

  private static byte[] parsePublicID(String text) {
    if (text == null || text.length() != 32) throw new IllegalArgumentException("PUBLIC_ARGUMENT");
    byte[] id = new byte[16];
    int any = 0;
    for (int index = 0; index < text.length(); index++) {
      char c = text.charAt(index);
      if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) throw new IllegalArgumentException("PUBLIC_ARGUMENT");
    }
    for (int i = 0; i < id.length; i++) {
      id[i] = (byte) Integer.parseInt(text.substring(i * 2, i * 2 + 2), 16);
      any |= id[i] & 255;
    }
    if (any == 0) throw new IllegalArgumentException("PUBLIC_ARGUMENT");
    return id;
  }

  @SuppressWarnings("deprecation")
  private static Context bootstrapTestContext(JSONObject environment) throws Exception {
    JSONObject bootstrap = put(new JSONObject(), "stage", "before-looper");
    put(environment, "testBootstrap", bootstrap);
    boolean threadLooperWasNull = Looper.myLooper() == null;
    boolean mainLooperWasNull = Looper.getMainLooper() == null;
    put(bootstrap, "threadLooperWasNull", threadLooperWasNull);
    put(bootstrap, "mainLooperWasNull", mainLooperWasNull);
    put(bootstrap, "preparedThreadLooper", false);
    put(bootstrap, "preparedMainLooper", false);
    put(bootstrap, "complete", false);
    if (threadLooperWasNull) {
      put(bootstrap, "stage", "prepare-shell-looper");
      // Only this isolated app_process test thread is initialized; no loop or UI starts.
      if (mainLooperWasNull) {
        Looper.prepareMainLooper();
        put(bootstrap, "preparedMainLooper", true);
      } else {
        Looper.prepare();
      }
      put(bootstrap, "preparedThreadLooper", true);
    }
    put(bootstrap, "threadLooperPresentAfterPreparation", Looper.myLooper() != null);
    put(bootstrap, "mainLooperPresentAfterPreparation", Looper.getMainLooper() != null);
    put(bootstrap, "stage", "load-activity-thread");
    Class<?> activityThread = Class.forName("android.app.ActivityThread");
    Method systemMain = activityThread.getDeclaredMethod("systemMain");
    systemMain.setAccessible(true);
    put(bootstrap, "stage", "invoke-system-main");
    Object thread = systemMain.invoke(null);
    Method getSystemContext = activityThread.getDeclaredMethod("getSystemContext");
    getSystemContext.setAccessible(true);
    put(bootstrap, "stage", "invoke-system-context");
    Object context = getSystemContext.invoke(thread);
    if (!(context instanceof Context)) throw new IllegalStateException("TEST_CONTEXT_UNAVAILABLE");
    put(bootstrap, "stage", "complete");
    put(bootstrap, "complete", true);
    return (Context) context;
  }

  private static void initializeTestProvider(JSONObject environment) throws Exception {
    JSONObject initialization = put(new JSONObject(), "stage", "inspect-provider");
    put(environment, "testProviderInitialization", initialization);
    Provider before = Security.getProvider("AndroidKeyStore");
    put(initialization, "providerPresentBefore", before != null);
    put(initialization, "providerClassBefore", before == null ? null : before.getClass().getName());
    put(initialization, "installAttempted", false);
    put(initialization, "complete", false);
    if (before == null) {
      String providerClass = "android.security.keystore2.AndroidKeyStoreProvider";
      put(initialization, "frameworkInstallClass", providerClass);
      put(initialization, "stage", "load-framework-provider");
      Class<?> frameworkProvider = Class.forName(providerClass);
      Method install = frameworkProvider.getDeclaredMethod("install");
      install.setAccessible(true);
      put(initialization, "stage", "invoke-framework-provider-install");
      put(initialization, "installAttempted", true);
      // Mirrors framework app initialization for this isolated shell test only.
      // No replacement provider or fallback key/authentication policy is supplied.
      install.invoke(null);
    }
    Provider after = Security.getProvider("AndroidKeyStore");
    put(initialization, "providerPresentAfter", after != null);
    put(initialization, "providerClassAfter", after == null ? null : after.getClass().getName());
    put(initialization, "stage", "complete");
    put(initialization, "complete", true);
  }

  private static JSONObject boundedPublicFailure(Exception error) {
    JSONArray chain = new JSONArray();
    Throwable current = error;
    // Public class/method names only; messages, input values and cause text are omitted.
    for (int depth = 0; current != null && depth < 4; depth++) {
      JSONObject item = put(new JSONObject(), "exceptionClass", current.getClass().getName());
      JSONArray frames = new JSONArray();
      StackTraceElement[] stack = current.getStackTrace();
      for (int index = 0; index < stack.length && index < 8; index++) {
        frames.put(put(put(new JSONObject(), "className", stack[index].getClassName()),
            "methodName", stack[index].getMethodName()));
      }
      put(item, "stackClassesAndMethods", frames);
      chain.put(item);
      Throwable next = current.getCause();
      if (next == current) break;
      current = next;
    }
    return put(put(new JSONObject(), "exceptionChain", chain), "messagesIncluded", false);
  }

  private static boolean aliasExists(String alias) throws Exception {
    KeyStore store = KeyStore.getInstance("AndroidKeyStore");
    store.load(null);
    return store.containsAlias(alias);
  }

  private static JSONObject keyFacts(AndroidVaultKeys.KeyFacts facts) {
    JSONObject value = new JSONObject();
    put(value, "alias", facts.alias);
    put(value, "algorithm", facts.algorithm);
    put(value, "keySizeBits", facts.keySizeBits);
    put(value, "origin", facts.origin);
    put(value, "purposes", facts.purposes);
    put(value, "blockMode", facts.blockMode);
    put(value, "encryptionPadding", facts.encryptionPadding);
    put(value, "userAuthenticationRequired", facts.userAuthenticationRequired);
    put(value, "userAuthenticationValidityDurationSeconds", facts.userAuthenticationValidityDurationSeconds);
    put(value, "userAuthenticationType", facts.userAuthenticationType);
    put(value, "insideSecureHardware", facts.insideSecureHardware);
    put(value, "userAuthenticationEnforcedBySecureHardware", facts.userAuthenticationEnforcedBySecureHardware);
    put(value, "securityLevelAvailable", facts.securityLevelAvailable);
    put(value, "securityLevel", facts.securityLevel);
    put(value, "securityLevelName", facts.securityLevelName);
    return value;
  }

  private static void guards(final AndroidVaultKeys keys) {
    final byte[][] invalidIDs = {null, new byte[0], new byte[16], new byte[15], new byte[17]};
    final String[] names = {"null", "empty", "zero", "short", "long"};
    for (int i = 0; i < invalidIDs.length; i++) {
      final byte[] id = invalidIDs[i];
      String name = names[i];
      assertion("alias-id-" + name, "WALLET_ID", new Action() {
        public void run() throws Exception { AndroidVaultKeys.aliasForWallet(id); }
      });
      assertion("exists-id-" + name, "WALLET_ID", new Action() {
        public void run() throws Exception { keys.exists(id); }
      });
      assertion("create-id-" + name, "WALLET_ID", new Action() {
        public void run() throws Exception { keys.create(id); }
      });
      assertion("open-id-" + name, "WALLET_ID", new Action() {
        public void run() throws Exception { keys.open(id); }
      });
    }
  }

  private static void inspectCreatedKey(final AndroidVaultKeys keys, final byte[] id, String alias) throws Exception {
    final AndroidVaultKeys.KeyHandle opened;
    try {
      opened = keys.open(id);
      observe("open-created-key", "OK", null);
    } catch (AndroidVaultKeys.Failure failure) {
      observe("open-created-key", failure.code().name(), null);
      notRun("key-info", "OPEN_REFUSED");
      notRun("same-cipher-unauthenticated-operation", "OPEN_REFUSED");
      return;
    }
    final AndroidVaultKeys.KeyFacts facts;
    try {
      facts = opened.facts();
      actualKeyInfoRead = true;
      observe("key-info", "OK", keyFacts(facts));
    } catch (AndroidVaultKeys.Failure failure) {
      observe("key-info", failure.code().name(), null);
      notRun("same-cipher-unauthenticated-operation", "KEY_INFO_REFUSED");
      return;
    }
    require("reported-key-policy", alias.equals(facts.alias) && "AES".equals(facts.algorithm)
        && facts.keySizeBits == 256 && facts.origin == KeyProperties.ORIGIN_GENERATED
        && facts.purposes == (KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
        && "GCM".equals(facts.blockMode) && "NoPadding".equals(facts.encryptionPadding)
        && facts.userAuthenticationRequired
        && (facts.userAuthenticationValidityDurationSeconds == 0 || facts.userAuthenticationValidityDurationSeconds == -1)
        && facts.userAuthenticationType == (KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL));
    assertion("create-collision", "KEY_EXISTS", new Action() {
      public void run() throws Exception { keys.create(id); }
    });
    final byte[][] invalidNonces = {null, new byte[0], new byte[11], new byte[13]};
    final String[] nonceNames = {"null", "empty", "short", "long"};
    for (int i = 0; i < invalidNonces.length; i++) {
      final byte[] nonce = invalidNonces[i];
      assertion("decrypt-nonce-" + nonceNames[i], "NONCE", new Action() {
        public void run() throws Exception { opened.prepareDecrypt(nonce); }
      });
    }
    final AndroidVaultKeys.PreparedOperation operation;
    try {
      operation = opened.prepareEncrypt();
      observe("prepare-encrypt", "OK", keyFacts(operation.facts()));
    } catch (AndroidVaultKeys.Failure failure) {
      observe("prepare-encrypt", failure.code().name(), null);
      notRun("same-cipher-unauthenticated-operation", "PREPARATION_REFUSED");
      return;
    }
    byte[] first = operation.nonce();
    byte[] untouched = first.clone();
    require("provider-nonce-width", first.length == 12);
    first[0] ^= 1;
    require("nonce-owned-copy", Arrays.equals(untouched, operation.nonce()) && first != operation.nonce());
    BiometricPrompt.CryptoObject object = operation.cryptoObject();
    Cipher cipher = object == null ? null : object.getCipher();
    require("prepared-same-cipher", cipher != null && operation.cryptoObject().getCipher() == cipher);
    if (cipher == null) {
      notRun("same-cipher-unauthenticated-operation", "CIPHER_ABSENT");
      return;
    }
    sameCipherUnauthenticatedAttempt = true;
    try {
      cipher.doFinal(new byte[] {80, 85, 66, 76, 73, 67, 95, 84, 69, 83, 84});
      unexpectedUnauthenticatedSuccess = true;
      observe("same-cipher-unauthenticated-operation", "UNEXPECTED_UNAUTHENTICATED_SUCCESS", null);
      require("per-use-auth-refuses-unauthenticated-operation", false);
    } catch (Exception refusal) {
      // Record the public exception class, never its message/cause/provider body.
      observe("same-cipher-unauthenticated-operation",
          refusal instanceof UserNotAuthenticatedException ? "USER_NOT_AUTHENTICATED" : "OPERATION_REFUSED",
          put(new JSONObject(), "exceptionClass", refusal.getClass().getName()));
    }
  }

  private static void execute(byte[] id, JSONObject environment, boolean securityContinuation) throws Exception {
    if (!securityContinuation) {
      assertion("null-context", "NULL_CONTEXT", new Action() {
        public void run() throws Exception { new AndroidVaultKeys(null); }
      });
    } else {
      put(environment, "skippedInputGuards", 21);
      put(environment, "reusedInputGuardEvidence", "actual-r3-device-run.stdout.raw");
      notRun("previously-passed-input-guards", "SECURITY_CONTINUATION_REUSES_R3_21_INPUT_GUARDS");
    }
    Context context = bootstrapTestContext(environment);
    Object service = context.getSystemService(Context.KEYGUARD_SERVICE);
    if (!(service instanceof KeyguardManager)) throw new IllegalStateException("TEST_KEYGUARD_UNAVAILABLE");
    boolean actualDeviceSecure = ((KeyguardManager) service).isDeviceSecure();
    put(environment, "deviceSecure", actualDeviceSecure);
    final AndroidVaultKeys keys = new AndroidVaultKeys(context);
    if (!securityContinuation) guards(keys);
    String alias = AndroidVaultKeys.aliasForWallet(id);
    put(environment, "publicTestAlias", alias);
    if (Build.VERSION.SDK_INT < 30) {
      assertion("unsupported-api-create", "UNSUPPORTED_API", new Action() {
        public void run() throws Exception { keys.create(id); }
      });
      notRun("key-create-positive", "API_BELOW_30");
      notRun("key-info", "API_BELOW_30");
      notRun("same-cipher-unauthenticated-operation", "API_BELOW_30");
      return;
    }
    require("keyguard-observation-agrees", keys.deviceSecure() == actualDeviceSecure);
    initializeTestProvider(environment);
    put(environment, "testStage", "alias-before-create");
    boolean before = aliasExists(alias);
    put(environment, "aliasExistedBefore", before);
    require("fresh-alias-absent", !before);
    if (before) {
      notRun("key-create-positive", "FRESH_ALIAS_REQUIRED");
      return;
    }
    require("candidate-exists-before-create", !keys.exists(id));
    if (!actualDeviceSecure) {
      assertion("insecure-device-create", "DEVICE_LOCK_REQUIRED", new Action() {
        public void run() throws Exception { keys.create(id); }
      });
      assertion("insecure-device-open", "DEVICE_LOCK_REQUIRED", new Action() {
        public void run() throws Exception { keys.open(id); }
      });
      boolean after = aliasExists(alias);
      put(environment, "aliasExistedAfter", after);
      require("insecure-create-leaves-alias-absent", !after && !keys.exists(id));
      notRun("key-create-positive", "DEVICE_HAS_NO_SECURE_LOCK");
      notRun("key-info", "DEVICE_HAS_NO_SECURE_LOCK");
      notRun("authentication-positive", "DEVICE_HAS_NO_SECURE_LOCK");
      notRun("aead-positive", "DEVICE_HAS_NO_SECURE_LOCK");
      notRun("same-cipher-unauthenticated-operation", "DEVICE_HAS_NO_SECURE_LOCK");
      return;
    }
    assertion("secure-device-open-missing", "KEY_MISSING", new Action() {
      public void run() throws Exception { keys.open(id); }
    });
    try {
      keys.create(id);
      actualKeyCreated = true;
      observe("key-create-positive", "OK", null);
    } catch (AndroidVaultKeys.Failure failure) {
      observe("key-create-positive", failure.code().name(), null);
      put(environment, "aliasExistedAfter", aliasExists(alias));
      notRun("key-info", "CREATION_REFUSED");
      notRun("same-cipher-unauthenticated-operation", "CREATION_REFUSED");
      notRun("authentication-positive", "AUTHENTICATION_NOT_REQUESTED");
      notRun("aead-positive", "CREATION_REFUSED");
      return;
    }
    boolean after = aliasExists(alias);
    put(environment, "aliasExistedAfter", after);
    require("created-alias-exists", after && keys.exists(id));
    inspectCreatedKey(keys, id, alias);
    notRun("authentication-positive", "AUTHENTICATION_NOT_REQUESTED");
    notRun("aead-positive", "UNAUTHENTICATED_OBSERVATION_ONLY");
  }

  public static void main(String[] args) {
    JSONObject environment = new JSONObject();
    put(environment, "apiLevel", Build.VERSION.SDK_INT);
    put(environment, "pid", Process.myPid());
    put(environment, "uid", Process.myUid());
    put(environment, "bootstrap", "test-only ActivityThread.systemMain/getSystemContext");
    try {
      if (args == null || (args.length != 1 && args.length != 2)) throw new IllegalArgumentException("PUBLIC_ARGUMENT");
      boolean securityContinuation = args.length == 2;
      if (securityContinuation && !"--security-continuation".equals(args[1])) throw new IllegalArgumentException("PUBLIC_ARGUMENT");
      byte[] id = parsePublicID(args[0]);
      put(environment, "publicTestWalletIDHex", args[0]);
      put(environment, "validationMode", securityContinuation ? "security-continuation" : "full");
      execute(id, environment, securityContinuation);
    } catch (Exception failure) {
      require("public-test-completed-without-abort", false);
      ERRORS.put(put(new JSONObject(), "code", fixedCode(failure)));
      JSONObject bootstrap = environment.optJSONObject("testBootstrap");
      if (bootstrap != null && !bootstrap.optBoolean("complete", false)) {
        put(bootstrap, "failureDiagnostic", boundedPublicFailure(failure));
      }
      // This CLI only processes public test material; no exception message is exposed.
      put(environment, "testFailureDiagnostic", boundedPublicFailure(failure));
      notRun("remaining-device-path", "PUBLIC_TEST_ABORTED");
    }
    JSONObject report = new JSONObject();
    put(report, "format", "superfast.f8.android-vault-key-public-result.v1");
    put(report, "result", failed == 0 ? "passed" : "failed");
    put(report, "publicTestDataOnly", true);
    put(report, "environment", environment);
    put(report, "counts", put(put(put(put(put(new JSONObject(), "cases", CASES.length()),
        "passed", passed), "failed", failed), "observations", observations), "notRun", notRun));
    put(report, "coverage", put(put(put(put(put(new JSONObject(), "actualKeyCreated", actualKeyCreated),
        "actualKeyInfoRead", actualKeyInfoRead), "sameCipherUnauthenticatedAttempt", sameCipherUnauthenticatedAttempt),
        "unexpectedUnauthenticatedSuccess", unexpectedUnauthenticatedSuccess), "authenticatedOperationSucceeded", false));
    put(report, "flags", put(put(put(put(put(new JSONObject(), "productionAccepted", false),
        "secretsAvailable", false), "fundsAuthorized", false), "professionalReview", false), "realAppUIDRun", false));
    put(report, "cases", CASES);
    put(report, "errors", ERRORS);
    System.out.println(MARKER + report.toString());
    if (failed != 0) System.exit(1);
  }
}
