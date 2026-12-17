package com.superfast.taskjournal;

import android.content.Context;
import android.os.Looper;
import java.io.File;
import java.io.IOException;

/** Local opaque ASCII journaling only. This class has no wallet or funds authority. */
public final class NativeTaskJournal {
  public static final long MAX_REVISION = 9007199254740991L;
  public static final int MAX_PAYLOAD_BYTES = 140000;

  public static final class Result {
    public final boolean present;
    public final Long revision;
    public final String payload;
    public final boolean durable;
    public final String errorCode;

    private Result(boolean present, Long revision, String payload, boolean durable, String errorCode) {
      this.present = present;
      this.revision = revision;
      this.payload = payload;
      this.durable = durable;
      this.errorCode = errorCode;
    }
  }

  private static final String[] ERROR_CODES = {
    "NULL", "JOURNAL_ID", "EXPECTED", "PAYLOAD_LENGTH", "DIRECTORY_POLICY",
    "UNSUPPORTED_FS", "FILE_POLICY", "BUSY", "IO", "LIMIT_INPUT", "TRUNCATED",
    "MAGIC", "VERSION", "RESERVED", "REVISION", "TRAILING", "CRC", "CONFLICT",
    "REVISION_EXHAUSTED", "MEMORY", "INTERNAL", "THREAD", "CONTEXT", "STOPPED",
    "NATIVE_LIBRARY", "PAYLOAD_ASCII", "WRITE_UNKNOWN"
  };
  private static final Result[] FAILURES = makeFailures();
  private static final Result MISSING = new Result(false, null, null, false, null);
  private static boolean nativeAttempted;
  private static boolean nativeReady;

  private final Object operationLock = new Object();
  private final String dataDirectory;
  private final String contextError;
  private boolean stopped;

  public NativeTaskJournal(Context context) {
    String ownedDirectory = null;
    String error = "CONTEXT";
    try {
      if (context != null && !context.isDeviceProtectedStorage()) {
        Context application = context.getApplicationContext();
        if (application != null && !application.isDeviceProtectedStorage()) {
          File data = application.getDataDir();
          File backup = application.getNoBackupFilesDir();
          if (data != null && backup != null && data.isAbsolute() && backup.isAbsolute()
              && backup.getParentFile() != null && "no_backup".equals(backup.getName())) {
            // Canonicalize only the two paths supplied by the trusted framework
            // Context. Android's system user0 alias can otherwise be a symlink.
            File canonicalData = data.getCanonicalFile();
            File canonicalBackup = backup.getCanonicalFile();
            if (canonicalBackup.getParentFile() != null
                && "no_backup".equals(canonicalBackup.getName())
                && canonicalData.equals(canonicalBackup.getParentFile())) {
              ownedDirectory = canonicalData.getPath();
              error = null;
            }
          }
        }
      }
    } catch (RuntimeException | IOException ignored) {
      error = "CONTEXT";
    } catch (OutOfMemoryError ignored) {
      error = "MEMORY";
    }
    dataDirectory = ownedDirectory;
    contextError = error;
  }

  /** Run on a worker. A main-thread caller is refused before waiting for the IO monitor. */
  public Result load(String journalIDHex) {
    if (isMainThread()) return failure("THREAD");
    synchronized (operationLock) {
      if (contextError != null) return failure(contextError);
      if (stopped) return failure("STOPPED");
      if (!validID(journalIDHex)) return failure("JOURNAL_ID");
      try {
        if (!nativeAvailable()) return failure("NATIVE_LIBRARY");
        Result result = nativeLoad(dataDirectory, journalIDHex);
        return validLoad(result) ? result : failure("INTERNAL");
      } catch (OutOfMemoryError ignored) {
        return failure("MEMORY");
      } catch (RuntimeException | LinkageError ignored) {
        return failure("INTERNAL");
      }
    }
  }

  /** Local CAS failure never authorizes a resend. Unknown outcomes stop this host. */
  public Result compareAndSwap(String journalIDHex, Long expectedRevision, String payload) {
    if (isMainThread()) return failure("THREAD");
    synchronized (operationLock) {
      if (contextError != null) return failure(contextError);
      if (stopped) return failure("STOPPED");
      if (!validID(journalIDHex)) return failure("JOURNAL_ID");
      if (expectedRevision != null
          && (expectedRevision.longValue() < 0 || expectedRevision.longValue() > MAX_REVISION)) {
        return failure("EXPECTED");
      }
      if (payload == null || payload.length() == 0 || payload.length() > MAX_PAYLOAD_BYTES) {
        return failure("PAYLOAD_LENGTH");
      }
      if (!printableASCII(payload)) return failure("PAYLOAD_ASCII");
      try {
        if (!nativeAvailable()) return failure("NATIVE_LIBRARY");
        Result result = nativeCompareAndSwap(dataDirectory, journalIDHex,
            expectedRevision != null, expectedRevision == null ? 0 : expectedRevision.longValue(), payload);
        if (!validCAS(result, expectedRevision, payload)) {
          stopped = true;
          return failure("WRITE_UNKNOWN");
        }
        if (result.errorCode != null && ("IO".equals(result.errorCode)
            || "MEMORY".equals(result.errorCode) || "INTERNAL".equals(result.errorCode)
            || "WRITE_UNKNOWN".equals(result.errorCode))) {
          stopped = true;
        }
        return result;
      } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
        stopped = true;
        return failure("WRITE_UNKNOWN");
      }
    }
  }

  private static Result[] makeFailures() {
    Result[] results = new Result[ERROR_CODES.length];
    for (int i = 0; i < results.length; ++i) {
      results[i] = new Result(false, null, null, false, ERROR_CODES[i]);
    }
    return results;
  }
  // Called by JNI before IO to retain immutable fixed failure results.
  private static Result failure(String code) {
    for (int i = 0; i < ERROR_CODES.length; ++i) {
      if (ERROR_CODES[i].equals(code)) return FAILURES[i];
    }
    return FAILURES[20]; // INTERNAL, without carrying unknown caller text.
  }
  private static boolean isMainThread() {
    Looper main = Looper.getMainLooper();
    return main != null && Looper.myLooper() == main;
  }
  private static synchronized boolean nativeAvailable() {
    if (!nativeAttempted) {
      nativeAttempted = true;
      try {
        System.loadLibrary("superfast_task_journal_jni");
        nativeReady = true;
      } catch (SecurityException | LinkageError ignored) {
        nativeReady = false;
      }
    }
    return nativeReady;
  }
  private static boolean validID(String id) {
    if (id == null || id.length() != 32) return false;
    boolean nonzero = false;
    for (int i = 0; i < id.length(); ++i) {
      char c = id.charAt(i);
      if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
      nonzero |= c != '0';
    }
    return nonzero;
  }
  private static boolean printableASCII(String value) {
    if (value == null || value.length() == 0 || value.length() > MAX_PAYLOAD_BYTES) return false;
    for (int i = 0; i < value.length(); ++i) {
      char c = value.charAt(i);
      if (c < 0x20 || c > 0x7e) return false;
    }
    return true;
  }
  private static boolean fixedFailure(Result result) {
    if (result == null || result.errorCode == null || result.present || result.revision != null
        || result.payload != null || result.durable) return false;
    for (String code : ERROR_CODES) {
      if (code.equals(result.errorCode)) return true;
    }
    return false;
  }
  private static boolean validLoad(Result result) {
    if (result == null) return false;
    if (result.errorCode != null) return fixedFailure(result);
    if (!result.present) return result.revision == null && result.payload == null && !result.durable;
    return result.revision != null && result.revision.longValue() >= 0
        && result.revision.longValue() <= MAX_REVISION && printableASCII(result.payload) && !result.durable;
  }
  private static boolean validCAS(Result result, Long expected, String payload) {
    if (result == null) return false;
    if (result.errorCode != null) return fixedFailure(result);
    long next = expected == null ? 0 : expected.longValue() + 1;
    return result.present && result.durable && result.revision != null
        && result.revision.longValue() == next && next <= MAX_REVISION && payload.equals(result.payload);
  }

  private static native Result nativeLoad(String appDataDirectory, String journalIDHex);
  private static native Result nativeCompareAndSwap(String appDataDirectory, String journalIDHex,
      boolean expectedPresent, long expectedRevision, String payload);
}
