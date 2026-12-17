package com.superfast.walletcustody;

import android.content.Context;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Looper;
import android.os.Process;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/** Native-only custody precursor. No RN registration, secret getter or signing API. */
final class NativeVaultHost implements AutoCloseable {
  private final Context application;
  private final String dataDirectory;
  private final AtomicBoolean closed = new AtomicBoolean();
  private final Set<OpenAttempt> attempts = ConcurrentHashMap.newKeySet();
  private final Set<CreateAttempt> creations = ConcurrentHashMap.newKeySet();
  private final AtomicBoolean creationStopped = new AtomicBoolean();
  private final Object creationGate = new Object();
  private static boolean libraryReady;

  static final class Identity {
    private final byte[] bytes;
    private Identity(byte[] packed) {
      if (packed == null || packed.length != 121) throw new IllegalStateException("IDENTITY");
      bytes = packed.clone();
    }
    byte[] publicBytes() { return bytes.clone(); }
  }

  NativeVaultHost(Context context) throws IOException {
    if (context == null || context.isDeviceProtectedStorage()) throw new IOException("CONTEXT");
    Context app = context.getApplicationContext();
    if (app == null || app.isDeviceProtectedStorage() || app.getApplicationInfo().uid != Process.myUid())
      throw new IOException("CONTEXT");
    File data = app.getDataDir(), backup = app.getNoBackupFilesDir();
    if (data == null || backup == null || !data.isAbsolute() || !backup.isAbsolute())
      throw new IOException("CONTEXT");
    File canonicalData = data.getCanonicalFile(), canonicalBackup = backup.getCanonicalFile();
    if (!"no_backup".equals(canonicalBackup.getName()) ||
        !canonicalData.equals(canonicalBackup.getParentFile())) throw new IOException("CONTEXT");
    application = app;
    dataDirectory = canonicalData.getPath();
  }

  /** Worker preparation. Opens an existing authenticated system key; never creates/replaces it. */
  OpenAttempt prepareOpen(byte[] walletId) throws IOException, AndroidVaultKeys.Failure,
      VaultAeadOperation.Failure {
    requireWorker();
    if (closed.get()) throw new IOException("CANCELLED");
    if (walletId == null || walletId.length != 16) throw new IOException("INPUT");
    byte[] id = walletId.clone();
    // Validate nonzero ID and actual lock/key policy before native IO/auth preparation.
    AndroidVaultKeys.KeyHandle key = new AndroidVaultKeys(application).open(id);
    ensureLibrary();
    byte[] blob = nativeLoad(dataDirectory, id);
    AndroidVaultAead operation = null;
    long handle = 0;
    try {
      if (blob == null) throw new IOException("MISSING");
      byte[][] parts = nativeParts(blob, id);
      try {
        operation = key.prepareDecrypt(parts[1]).bind(parts[0], parts[2], 120000);
      } finally {
        for (byte[] part : parts) if (part != null) Arrays.fill(part, (byte) 0);
      }
      handle = nativeBegin();
      OpenAttempt attempt = new OpenAttempt(handle, id, blob, operation);
      attempts.add(attempt);
      if (closed.get()) { attempt.cancel(); throw new IOException("CANCELLED"); }
      return attempt;
    } catch (IOException | RuntimeException | Error | AndroidVaultKeys.Failure |
        VaultAeadOperation.Failure failure) {
      if (handle != 0) nativeCancel(handle);
      if (operation != null) operation.cancel();
      Arrays.fill(id, (byte) 0);
      if (blob != null) Arrays.fill(blob, (byte) 0);
      throw failure;
    }
  }

  final class OpenAttempt implements AutoCloseable {
    private final long handle;
    private final byte[] id, blob;
    private final AndroidVaultAead operation;
    private final AtomicBoolean attempted = new AtomicBoolean();
    private final AtomicBoolean cancelled = new AtomicBoolean();
    private final Object publication = new Object();

    private OpenAttempt(long handle, byte[] id, byte[] blob, AndroidVaultAead operation) {
      this.handle = handle; this.id = id; this.blob = blob; this.operation = operation;
    }
    BiometricPrompt.CryptoObject cryptoObject() { return operation.cryptoObject(); }

    /** Future native prompt passes the real AuthenticationResult, never a boolean. */
    Identity complete(BiometricPrompt.AuthenticationResult authenticated) throws IOException {
      requireWorker();
      if (!attempted.compareAndSet(false, true)) throw new IOException("USED");
      byte[] result = null;
      try {
        if (cancelled.get() || closed.get()) throw new IOException("CANCELLED");
        // AEAD completion and secret-array wiping happen inside this private JNI call.
        result = nativeVerify(handle, id, blob, operation, authenticated);
        synchronized (publication) {
          if (cancelled.get() || closed.get()) throw new IOException("CANCELLED");
          return new Identity(result);
        }
      } finally {
        if (result != null) Arrays.fill(result, (byte) 0);
        nativeCancel(handle);
        cleanup();
      }
    }
    void cancel() {
      synchronized (publication) { cancelled.set(true); }
      nativeCancel(handle); // Fast native revocation before any synchronous Cipher cleanup.
      if (attempted.compareAndSet(false, true)) cleanup();
      // An executing worker owns cleanup. Cancellation never frees its private buffers.
    }
    private void cleanup() {
      operation.cancel(); Arrays.fill(blob, (byte) 0); Arrays.fill(id, (byte) 0);
      attempts.remove(this);
    }
    @Override public void close() { cancel(); }
  }

  /** Native-only precursor. Protected backup/input UI and product enablement are absent. */
  CreateAttempt prepareCreatePrecursor() throws IOException, AndroidVaultKeys.Failure {
    requireWorker();
    if (closed.get()) throw new IOException("CANCELLED");
    if (creationStopped.get()) throw new IOException("OUTCOME_REVIEW_REQUIRED");
    ensureLibrary();
    long handle = nativeBegin(); // Register owner before any entropy/KDF worker can run.
    CreateAttempt attempt = null;
    boolean returned = false;
    try {
      attempt = registerCreation(handle);
      attempt.requireActive();
      DraftPlan plan = nativePrepareDraft(handle);
      attempt.installPlan(plan);
      attempt.requireActive();
      AndroidVaultKeys.PreparedOperation operation =
          new AndroidVaultKeys(application).create(plan.walletId).prepareEncrypt();
      attempt.installOperation(operation);
      byte[] nonce = operation.nonce();
      try {
        int code = nativeBindDraft(handle, nonce);
        if (code != 0) throw new IOException(VaultPublicationResult.codeName(code));
      } finally { Arrays.fill(nonce, (byte) 0); }
      synchronized (attempt.publication) { attempt.requireActive(); attempt.ready = true; }
      returned = true;
      return attempt;
    } finally {
      if (!returned) { if (attempt != null) attempt.cancel(); else nativeCancel(handle); }
    }
  }

  private static final class DraftPlan {
    private final long id;
    private final byte[] walletId, identity;
    private DraftPlan(long id, byte[] walletId, byte[] identity) {
      this.id = id; this.walletId = walletId.clone(); this.identity = identity.clone();
    }
  }
  private CreateAttempt registerCreation(long handle) throws IOException {
    synchronized (creationGate) {
      if (closed.get()) throw new IOException("CANCELLED");
      if (creationStopped.get()) throw new IOException("OUTCOME_REVIEW_REQUIRED");
      CreateAttempt attempt = new CreateAttempt(handle); creations.add(attempt); return attempt;
    }
  }
  private void cancelOtherCreations(CreateAttempt observed) {
    // The shared stop has already been recorded at result finalization. Cleanup
    // is outside both locks; success does not depend on iterator/cancel timing.
    for (CreateAttempt other : creations) if (other != observed) other.cancel();
  }
  /** Only the protected native owner calls after its backup/review arm. Its ID
   * remains native-only; C separately enforces the protected draft's gate. */
  CreateAttempt prepareOwnedDraft(long ownedId) throws IOException, AndroidVaultKeys.Failure {
    requireWorker();
    if (closed.get() || creationStopped.get()) throw new IOException("CANCELLED");
    byte[] publicPlan = nativeOwnedPlan(ownedId); // C checks protected purpose + armed owner.
    if (publicPlan == null || publicPlan.length != 137) throw new IOException("IDENTITY");
    CreateAttempt attempt = registerCreation(ownedId);
    boolean returned = false;
    try {
      attempt.requireActive();
      DraftPlan plan = new DraftPlan(ownedId, Arrays.copyOfRange(publicPlan, 0, 16),
          Arrays.copyOfRange(publicPlan, 16, 137));
      attempt.installPlan(plan);
      AndroidVaultKeys.PreparedOperation operation = new AndroidVaultKeys(application).create(plan.walletId).prepareEncrypt();
      attempt.installOperation(operation);
      byte[] nonce = operation.nonce();
      try { int code = nativeBindDraft(ownedId, nonce); if (code != 0) throw new IOException(VaultPublicationResult.codeName(code)); }
      finally { Arrays.fill(nonce, (byte) 0); }
      synchronized (attempt.publication) { attempt.requireActive(); attempt.ready = true; }
      returned = true; return attempt;
    } finally { if (!returned) attempt.cancel(); }
  }
  final class CreateAttempt implements AutoCloseable {
    private final long handle;
    private final Object publication = new Object();
    private final AtomicBoolean attempted = new AtomicBoolean(), cancelled = new AtomicBoolean();
    private AndroidVaultKeys.PreparedOperation operation;
    private VaultPublicationResult result;
    private boolean ready;

    private CreateAttempt(long handle) { this.handle = handle; }
    private void requireActive() throws IOException {
      if (cancelled.get() || closed.get()) throw new IOException("CANCELLED");
    }
    private void installPlan(DraftPlan plan) throws IOException {
      synchronized (publication) {
        requireActive();
        if (plan == null || plan.id != handle) throw new IOException("IDENTITY");
        result = new VaultPublicationResult(plan.walletId, plan.identity);
      }
    }
    private void installOperation(AndroidVaultKeys.PreparedOperation prepared) throws IOException {
      synchronized (publication) {
        if (cancelled.get() || closed.get()) { prepared.cancel(); throw new IOException("CANCELLED"); }
        operation = prepared;
      }
    }
    BiometricPrompt.CryptoObject cryptoObject() throws IOException {
      synchronized (publication) {
        requireActive();
        if (!ready) throw new IOException("USED");
        return operation.cryptoObject();
      }
    }
    VaultPublicationResult complete(BiometricPrompt.AuthenticationResult authenticated) throws IOException {
      requireWorker();
      if (!attempted.compareAndSet(false, true)) throw new IOException("USED");
      AndroidVaultKeys.PreparedOperation prepared;
      int status;
      try {
        synchronized (publication) {
          requireActive();
          if (!ready || result == null) throw new IOException("USED");
          synchronized (creationGate) {
            requireActive();
            if (creationStopped.get()) throw new IOException("OUTCOME_REVIEW_REQUIRED");
            prepared = operation;
            // This reserves publication entry, not physical IO. A stop can race
            // an entered worker; finalization checks the shared stop separately.
          }
        }
        try {
          // No external path/blob/secret or auth boolean; private Context and this attempt only.
          status = nativePublishDraft(dataDirectory, handle, prepared, authenticated);
        } catch (RuntimeException | LinkageError | OutOfMemoryError failure) {
          // A native/VM exception cannot prove that publication did not start.
          status = VaultPublicationResult.packed(VaultPublicationResult.UNKNOWN, VaultPublicationResult.WRITE_UNKNOWN);
        }
        boolean stopObserved;
        synchronized (publication) {
          synchronized (creationGate) {
            if (cancelled.get() || closed.get() || creationStopped.get())
              status = VaultPublicationResult.ownerRevoked(status);
            result.finish(status);
            stopObserved = result.requiresObservation();
            if (stopObserved) creationStopped.set(true);
            // Success and observation-stop linearize at this shared gate. A
            // result finalized earlier is not retroactively called unwritten.
          }
        }
        if (stopObserved) cancelOtherCreations(this);
        return result;
      } finally {
        nativeCancel(handle);
        cleanup();
      }
    }
    void cancel() {
      synchronized (publication) { cancelled.set(true); }
      nativeCancel(handle);
      if (attempted.compareAndSet(false, true)) cleanup();
    }
    private void cleanup() {
      synchronized (publication) { if (operation != null) { operation.cancel(); operation = null; } }
      creations.remove(this);
    }
    @Override public void close() { cancel(); }
  }
  @Override public void close() {
    synchronized (creationGate) { closed.set(true); }
    for (OpenAttempt attempt : attempts) attempt.cancel();
    for (CreateAttempt attempt : creations) attempt.cancel();
  }
  private static void requireWorker() throws IOException {
    if (Looper.myLooper() == Looper.getMainLooper()) throw new IOException("THREAD");
  }
  private static synchronized void ensureLibrary() {
    if (!libraryReady) { System.loadLibrary("superfast_wallet_custody_host"); libraryReady = true; }
  }
  private static native byte[] nativeLoad(String frameworkDataDirectory, byte[] walletId) throws IOException;
  private static native byte[][] nativeParts(byte[] blob, byte[] walletId) throws IOException;
  private static native long nativeBegin() throws IOException;
  private static native void nativeCancel(long handle);
  private static native byte[] nativeVerify(long handle, byte[] walletId, byte[] blob,
      AndroidVaultAead operation, BiometricPrompt.AuthenticationResult authenticated) throws IOException;
  private static native DraftPlan nativePrepareDraft(long ownedHandle) throws IOException;
  private static native byte[] nativeOwnedPlan(long ownedHandle) throws IOException;
  private static native int nativeBindDraft(long ownedHandle, byte[] providerNonce);
  private static native int nativePublishDraft(String frameworkDataDirectory, long ownedHandle,
      AndroidVaultKeys.PreparedOperation operation, BiometricPrompt.AuthenticationResult authenticated);
}
