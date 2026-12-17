package com.superfast.walletcustody;

import android.app.Activity;
import android.app.KeyguardManager;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.IOException;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Only the protected native Activity constructs this owner. No public launch,
 * secret getter, Intent payload/result, RN registration or confirmation handle. */
final class NativeCustodyOwner implements AutoCloseable {
  private static final int NATIVE_HANDLE = 4, NATIVE_EXPIRED = 7, NATIVE_CLOCK = 8;
  interface Screen {
    void preview(byte[] publicPlan, boolean importing);
    void backup(byte[] ownedWords) throws Exception;
    void challenge(int[] positions);
    void readyForCommit();
    void status(String code);
    void clearSecrets();
    void published(VaultPublicationResult result);
  }
  private final Activity activity;
  private final Screen screen;
  private final NativeVaultHost host;
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private final Handler main = new Handler(Looper.getMainLooper());
  private final CustodyOwnerState state;
  private final long ownerElapsedStart, ownerElapsedDeadline;
  private byte[] plan;
  private NativeVaultHost.CreateAttempt attempt;
  private CancellationSignal prompt;
  private VaultPublicationResult lastPublication; // Public disk facts survive a late owner revocation.
  private final Runnable tick = new Runnable() {
    @Override public void run() {
      if (!ownerAvailable()) return;
      int nativeCode = nativeCheck(state.epoch);
      // Publication consumes its ID before its queued Java result is delivered.
      // HANDLE during this owner's WRITING is awaiting that result, not expiry.
      // The original native worker deadline, independent elapsed deadline and
      // lifecycle/keyguard revocation still apply. No ID or owner is revived.
      if (nativeCode != 0 && !(nativeCode == NATIVE_HANDLE && state.phase() == CustodyOwnerState.Phase.WRITING)) {
        invalidate(nativeCode == NATIVE_EXPIRED ? "EXPIRED" : nativeCode == NATIVE_CLOCK ? "CLOCK" : "CANCELLED"); return;
      }
      main.postDelayed(this, 250);
    }
  };
  NativeCustodyOwner(Activity activity, Screen screen, boolean importing) throws IOException {
    if (Looper.myLooper() != Looper.getMainLooper()) throw new IOException("THREAD");
    long elapsed = SystemClock.elapsedRealtime();
    if (elapsed < 0 || elapsed > Long.MAX_VALUE - 120000) throw new IOException("CLOCK");
    ownerElapsedStart = elapsed; ownerElapsedDeadline = elapsed + 120000;
    this.activity = activity; this.screen = screen;
    host = new NativeVaultHost(activity);
    System.loadLibrary("superfast_wallet_custody_host");
    state = new CustodyOwnerState(nativeBegin(importing ? 2 : 1), importing);
    main.post(tick);
    if (!importing) prepare(null, null, 0);
  }
  boolean authenticating() { return state.phase() == CustodyOwnerState.Phase.AUTH; }
  /** Main-thread owner bound starts before nativeBegin and never refreshes.
   * elapsedRealtime includes suspension; it is NOT the native MONOTONIC clock. */
  private boolean ownerAvailable() {
    if (!state.active()) return false;
    if (locked()) { invalidate("LOCKED"); return false; }
    long now = SystemClock.elapsedRealtime();
    if (now < ownerElapsedStart) { invalidate("CLOCK"); return false; }
    if (now >= ownerElapsedDeadline) { invalidate("EXPIRED"); return false; }
    return true;
  }
  private boolean locked() {
    KeyguardManager keyguard = activity.getSystemService(KeyguardManager.class);
    return keyguard == null || !keyguard.isDeviceSecure() || keyguard.isDeviceLocked();
  }
  void importInput(byte[] words, byte[] passphrase, long exactIndex) {
    if (!ownerAvailable() || !state.move(state.epoch, CustodyOwnerState.Phase.INPUT, CustodyOwnerState.Phase.PREPARING)) {
      Arrays.fill(words, (byte) 0); Arrays.fill(passphrase, (byte) 0); return;
    }
    prepare(words, passphrase, exactIndex);
  }
  private void prepare(byte[] words, byte[] passphrase, long index) {
    final long epoch = state.epoch;
    worker.execute(() -> {
      try {
        byte[] prepared = state.importing ? nativeImport(epoch, words, passphrase, index) : nativeGenerate(epoch);
        main.post(() -> {
          if (!ownerAvailable() || !state.move(epoch, CustodyOwnerState.Phase.PREPARING, CustodyOwnerState.Phase.PREVIEW)) return;
          plan = prepared; screen.preview(prepared, state.importing);
        });
      } catch (Exception | LinkageError | OutOfMemoryError failure) { fail("RECOVERY_FAILED"); }
      finally { if (words != null) Arrays.fill(words, (byte) 0); if (passphrase != null) Arrays.fill(passphrase, (byte) 0); }
    });
  }
  void showBackup() {
    if (!ownerAvailable() || !state.accepts(state.epoch, CustodyOwnerState.Phase.PREVIEW) || state.importing) return;
    int code = nativeShow(state.epoch);
    if (code != 0 || !state.move(state.epoch, CustodyOwnerState.Phase.PREVIEW, CustodyOwnerState.Phase.BACKUP)) invalidate("BACKUP_FAILED");
  }
  @SuppressWarnings("unused") // private synchronous JNI consumer; never a secret getter.
  private boolean acceptBackup(long epoch, byte[] words) {
    if (!ownerAvailable() || !state.accepts(epoch, CustodyOwnerState.Phase.PREVIEW)) return false;
    try { screen.backup(words); return true; } catch (Exception failure) { return false; }
  }
  void hideBackup() {
    if (!ownerAvailable() || !state.move(state.epoch, CustodyOwnerState.Phase.BACKUP, CustodyOwnerState.Phase.CHALLENGE)) return;
    screen.clearSecrets();
    try { screen.challenge(nativeHide(state.epoch)); } catch (IOException failure) { invalidate("BACKUP_FAILED"); }
  }
  void verifyBackup(byte[] typed) {
    try {
      if (!ownerAvailable() || !state.accepts(state.epoch, CustodyOwnerState.Phase.CHALLENGE)) return;
      if (nativeVerifyBackup(state.epoch, typed) != 0) { invalidate("BACKUP_MISMATCH"); return; }
      if (ownerAvailable() && state.move(state.epoch, CustodyOwnerState.Phase.CHALLENGE, CustodyOwnerState.Phase.REVIEW)) {
        screen.clearSecrets(); screen.readyForCommit();
      }
    } finally { Arrays.fill(typed, (byte) 0); }
  }
  /** Called only by this Activity's unobscured native review-button action. */
  void commitReviewed() {
    CustodyOwnerState.Phase expected = state.importing ? CustodyOwnerState.Phase.PREVIEW : CustodyOwnerState.Phase.REVIEW;
    if (!ownerAvailable() || !state.move(state.epoch, expected, CustodyOwnerState.Phase.PROVIDER)) return;
    if (nativeArm(state.epoch) != 0) { invalidate("USED"); return; }
    screen.clearSecrets(); screen.status("AUTH_PREPARING");
    final long epoch = state.epoch;
    worker.execute(() -> {
      try {
        NativeVaultHost.CreateAttempt ready = host.prepareOwnedDraft(epoch);
        main.post(() -> {
          if (!ownerAvailable() || !state.move(epoch, CustodyOwnerState.Phase.PROVIDER, CustodyOwnerState.Phase.AUTH)) { ready.cancel(); return; }
          attempt = ready; authenticate(epoch, ready);
        });
      } catch (Exception | LinkageError | OutOfMemoryError failure) { fail("AUTH_UNAVAILABLE"); }
    });
  }
  private void authenticate(long epoch, NativeVaultHost.CreateAttempt ready) {
    if (Build.VERSION.SDK_INT < 30 || !ownerAvailable()) { invalidate("AUTH_UNAVAILABLE"); return; }
    try {
      prompt = new CancellationSignal();
      BiometricPrompt biometric = new BiometricPrompt.Builder(activity).setTitle("保存钱包")
          .setSubtitle("验证本次密文保存")
          .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG |
              BiometricManager.Authenticators.DEVICE_CREDENTIAL).build();
      biometric.authenticate(ready.cryptoObject(), prompt, activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
        @Override public void onAuthenticationError(int code, CharSequence ignored) { if (state.accepts(epoch, CustodyOwnerState.Phase.AUTH)) invalidate("AUTH_CANCELLED"); }
        @Override public void onAuthenticationFailed() { if (state.accepts(epoch, CustodyOwnerState.Phase.AUTH)) screen.status("AUTH_RETRY"); }
        @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
          if (!ownerAvailable() || !state.move(epoch, CustodyOwnerState.Phase.AUTH, CustodyOwnerState.Phase.WRITING)) { ready.cancel(); return; }
          screen.status("SAVING");
          worker.execute(() -> {
            try {
              VaultPublicationResult publication = ready.complete(result);
              main.post(() -> {
                lastPublication = publication;
                if (ownerAvailable() && state.accepts(epoch, CustodyOwnerState.Phase.WRITING)) {
                  state.revoke(); main.removeCallbacks(tick); screen.published(publication); host.close(); worker.shutdown();
                } else { publication.revokeOwner(); screen.published(publication); }
                // A revoked owner gets only an explicit revoked/unknown disk fact,
                // never late success, identity, retry, overwrite or key deletion.
              });
            } catch (Exception | LinkageError | OutOfMemoryError failure) { fail("OUTCOME_REVIEW_REQUIRED"); }
          });
        }
      });
    } catch (Exception | LinkageError failure) { invalidate("AUTH_UNAVAILABLE"); }
  }
  private void fail(String code) { main.post(() -> { if (state.active()) invalidate(code); }); }
  void invalidate(String code) {
    if (!state.active()) return;
    if (state.phase() == CustodyOwnerState.Phase.WRITING) code = "OUTCOME_REVIEW_REQUIRED";
    state.revoke(); main.removeCallbacks(tick); nativeCancel(state.epoch);
    if (prompt != null) prompt.cancel();
    if (attempt != null) attempt.cancel();
    host.close(); screen.clearSecrets(); screen.status(code); worker.shutdown();
  }
  @Override public void close() { invalidate("CANCELLED"); }
  private static native long nativeBegin(int purpose) throws IOException;
  private static native void nativeCancel(long id);
  private static native int nativeCheck(long id);
  private static native byte[] nativeGenerate(long id) throws IOException;
  private static native byte[] nativeImport(long id, byte[] mnemonic, byte[] passphrase, long exactIndex) throws IOException;
  private native int nativeShow(long id);
  private static native int[] nativeHide(long id) throws IOException;
  private static native int nativeVerifyBackup(long id, byte[] threeWords);
  private static native int nativeArm(long id);
}
