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
  @Override public void close() {
    closed.set(true);
    for (OpenAttempt attempt : attempts) attempt.cancel();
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
}
