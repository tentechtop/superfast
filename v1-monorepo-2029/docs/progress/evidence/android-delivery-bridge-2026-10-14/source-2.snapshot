package com.superfast.delivery;

import androidx.annotation.Nullable;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.module.annotations.ReactModule;
import com.superfast.taskjournal.NativeTaskJournal;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Internal opaque ASCII journal bridge; no transaction, signature or funds permission. */
@ReactModule(name = SuperfastTaskJournalModule.NAME)
public final class SuperfastTaskJournalModule extends ReactContextBaseJavaModule {
  public static final String NAME = "SuperfastTaskJournal";
  private static final int MAX_PENDING = 16;
  private final Object stateLock = new Object();
  private final LinkedHashSet<Task> pending = new LinkedHashSet<>();
  private final ThreadPoolExecutor worker;
  private boolean invalidated;
  private boolean stopped;
  // Accessed only by the single worker. Construction obtains Context paths and
  // must never be moved into the module constructor, constants or package.
  private NativeTaskJournal host;

  public SuperfastTaskJournalModule(ReactApplicationContext context) {
    super(context);
    worker = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(MAX_PENDING), runnable -> {
          Thread thread = new Thread(runnable, "SuperfastTaskJournal-worker");
          thread.setDaemon(true);
          return thread;
        }, new ThreadPoolExecutor.AbortPolicy());
  }

  @Override
  public String getName() { return NAME; }

  @Override
  public Map<String, Object> getConstants() {
    return Collections.<String, Object>singletonMap("protocolVersion", 1);
  }

  @ReactMethod
  public void load(String journalID, Promise promise) {
    if (promise == null) return;
    if (!validID(journalID)) {
      resolveFailure(promise, "JOURNAL_ID");
      return;
    }
    submit(journalID, null, null, false, promise);
  }

  @ReactMethod
  public void compareAndSwap(String journalID, @Nullable Double expectedRevision,
      String payload, Promise promise) {
    if (promise == null) return;
    if (!validID(journalID)) {
      resolveFailure(promise, "JOURNAL_ID");
      return;
    }
    if (!validExpected(expectedRevision)) {
      resolveFailure(promise, "EXPECTED");
      return;
    }
    if (payload == null || payload.length() == 0
        || payload.length() > NativeTaskJournal.MAX_PAYLOAD_BYTES) {
      resolveFailure(promise, "PAYLOAD_LENGTH");
      return;
    }
    if (!ascii(payload)) {
      resolveFailure(promise, "PAYLOAD_ASCII");
      return;
    }
    try {
      // String and boxed numbers are immutable. Own this normalized revision
      // and parameter tuple before enqueuing; no caller map or buffer is kept.
      Long expected = expectedRevision == null ? null : Long.valueOf(expectedRevision.longValue());
      submit(journalID, expected, payload, true, promise);
    } catch (OutOfMemoryError ignored) {
      resolveFailure(promise, "MEMORY"); // The request has not entered native IO.
    }
  }

  private void submit(String id, Long expected, String payload, boolean write, Promise promise) {
    synchronized (stateLock) {
      if (invalidated) { resolveFailure(promise, "INVALIDATED"); return; }
      if (stopped) { resolveFailure(promise, "STOPPED"); return; }
      if (pending.size() >= MAX_PENDING) { resolveFailure(promise, "QUEUE_FULL"); return; }
      Task task = null;
      try {
        task = new Task(id, expected, payload, write, promise);
        pending.add(task);
        worker.execute(task);
      } catch (RejectedExecutionException ignored) {
        if (task != null) { task.settled = true; pending.remove(task); }
        resolveFailure(promise, invalidated ? "INVALIDATED" : "QUEUE_FULL");
      } catch (RuntimeException | OutOfMemoryError ignored) {
        if (task != null) { task.settled = true; pending.remove(task); }
        resolveFailure(promise, "MEMORY");
      }
    }
  }

  private final class Task implements Runnable {
    final String id;
    final Long expected;
    final String payload;
    final boolean write;
    final Promise promise;
    boolean settled;
    boolean mayWrite;

    Task(String id, Long expected, String payload, boolean write, Promise promise) {
      this.id = id;
      this.expected = expected;
      this.payload = payload;
      this.write = write;
      this.promise = promise;
    }

    @Override
    public void run() {
      synchronized (stateLock) {
        if (settled) return;
        if (invalidated || stopped) {
          settleFailure(this, invalidated ? "INVALIDATED" : "STOPPED");
          return;
        }
      }
      NativeTaskJournal.Result result;
      try {
        if (host == null) host = new NativeTaskJournal(getReactApplicationContext());
        synchronized (stateLock) {
          if (settled) return;
          if (invalidated || stopped) {
            settleFailure(this, invalidated ? "INVALIDATED" : "STOPPED");
            return;
          }
          // Cancellation after this boundary cannot establish that the CAS
          // was not entered. No lifecycle code interrupts or retries native IO.
          mayWrite = write;
        }
        result = write ? host.compareAndSwap(id, expected, payload) : host.load(id);
      } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
        finishFailure(this, mayWrite ? "WRITE_UNKNOWN" : "INTERNAL");
        return;
      }
      synchronized (stateLock) {
        if (settled) return; // Invalidate already delivered cancellation/unknown.
      }
      if (!validResult(result, this)) {
        finishFailure(this, mayWrite ? "WRITE_UNKNOWN" : "INTERNAL");
        return;
      }
      WritableMap packet;
      try {
        packet = packet(result);
      } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
        finishFailure(this, mayWrite ? "WRITE_UNKNOWN" : "MEMORY");
        return;
      }
      synchronized (stateLock) {
        if (settled) return;
        if (invalidated) {
          settleFailure(this, mayWrite ? "WRITE_UNKNOWN" : "INVALIDATED");
          if (mayWrite) stopPending();
          return;
        }
        if (write && uncertain(result.errorCode)) {
          stopped = true;
        }
        settled = true;
        try {
          // A short serialization lock orders delivery against invalidate.
          // This enqueues a result; it cannot prove that a JS runtime consumed it.
          promise.resolve(packet);
        } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
          if (mayWrite) stopped = true;
          rejectFixed(promise, mayWrite ? "WRITE_UNKNOWN" : "INTERNAL");
        } finally {
          // Keep the running request in the16 total until its delivery attempt
          // ends, including a reentrant request from a Promise implementation.
          pending.remove(this);
        }
        if (stopped) stopPending();
      }
    }
  }

  private void finishFailure(Task task, String code) {
    synchronized (stateLock) {
      if (task.settled) return;
      if (task.mayWrite && "WRITE_UNKNOWN".equals(code)) stopped = true;
      settleFailure(task, code);
      if (stopped) stopPending();
    }
  }
  // These state mutation/settlement helpers are called only under stateLock.
  private void settleFailure(Task task, String code) {
    if (task.settled) { pending.remove(task); return; }
    task.settled = true;
    pending.remove(task);
    resolveFailure(task.promise, code);
  }
  private void stopPending() {
    stopped = true;
    worker.getQueue().clear();
    while (!pending.isEmpty()) {
      Task task = pending.iterator().next();
      settleFailure(task, task.mayWrite ? "WRITE_UNKNOWN" : "STOPPED");
    }
  }
  @Override
  public void invalidate() {
    synchronized (stateLock) {
      if (invalidated) return;
      invalidated = true;
      worker.getQueue().clear();
      while (!pending.isEmpty()) {
        Task task = pending.iterator().next();
        if (task.mayWrite) stopped = true;
        settleFailure(task, task.mayWrite ? "WRITE_UNKNOWN" : "INVALIDATED");
      }
      // Do not shutdownNow: interrupting a possibly publishing native CAS does
      // not roll it back. Its eventual result is ignored after settlement.
      worker.shutdown();
    }
    super.invalidate();
  }
  @Override
  @SuppressWarnings("removal")
  public void onCatalystInstanceDestroy() { invalidate(); }

  private static WritableMap packet(NativeTaskJournal.Result result) {
    WritableMap packet = Arguments.createMap();
    packet.putBoolean("present", result.present);
    if (result.revision == null) packet.putNull("revision");
    else packet.putDouble("revision", result.revision.doubleValue());
    if (result.payload == null) packet.putNull("payload");
    else packet.putString("payload", result.payload);
    packet.putBoolean("durable", result.durable);
    if (result.errorCode == null) packet.putNull("errorCode");
    else packet.putString("errorCode", result.errorCode);
    return packet;
  }
  private static void resolveFailure(Promise promise, String code) {
    try {
      WritableMap packet = Arguments.createMap();
      packet.putBoolean("present", false);
      packet.putNull("revision");
      packet.putNull("payload");
      packet.putBoolean("durable", false);
      packet.putString("errorCode", code);
      promise.resolve(packet);
    } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
      rejectFixed(promise, code);
    }
  }
  private static void rejectFixed(Promise promise, String code) {
    try { promise.reject(code, code); }
    catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {
      // A destroyed/failing VM cannot acknowledge delivery. No exception text
      // or cause is exposed, and a possible CAS has already stopped this host.
    }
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
  private static boolean validExpected(Double expected) {
    if (expected == null) return true;
    double value = expected.doubleValue();
    return !Double.isNaN(value) && !Double.isInfinite(value) && value >= 0
        && value <= NativeTaskJournal.MAX_REVISION && value == Math.rint(value)
        && Double.doubleToRawLongBits(value) != Double.doubleToRawLongBits(-0.0d);
  }
  private static boolean ascii(String value) {
    if (value == null || value.length() == 0
        || value.length() > NativeTaskJournal.MAX_PAYLOAD_BYTES) return false;
    for (int i = 0; i < value.length(); ++i) {
      char c = value.charAt(i);
      if (c < 0x20 || c > 0x7e) return false;
    }
    return true;
  }
  private static boolean validResult(NativeTaskJournal.Result result, Task task) {
    if (result == null) return false;
    if (result.errorCode != null) {
      return fixedNativeCode(result.errorCode) && !result.present && result.revision == null
          && result.payload == null && !result.durable;
    }
    if (!result.present) {
      return !task.write && result.revision == null && result.payload == null && !result.durable;
    }
    if (result.revision == null || result.revision.longValue() < 0
        || result.revision.longValue() > NativeTaskJournal.MAX_REVISION || !ascii(result.payload)) {
      return false;
    }
    if (!task.write) return !result.durable;
    long next = task.expected == null ? 0 : task.expected.longValue() + 1;
    return result.durable && result.revision.longValue() == next && task.payload.equals(result.payload);
  }
  private static boolean uncertain(String code) {
    return "IO".equals(code) || "MEMORY".equals(code) || "INTERNAL".equals(code)
        || "WRITE_UNKNOWN".equals(code) || "STOPPED".equals(code);
  }
  private static boolean fixedNativeCode(String code) {
    switch (code) {
      case "NULL": case "JOURNAL_ID": case "EXPECTED": case "PAYLOAD_LENGTH":
      case "DIRECTORY_POLICY": case "UNSUPPORTED_FS": case "FILE_POLICY":
      case "BUSY": case "IO": case "LIMIT_INPUT": case "TRUNCATED": case "MAGIC":
      case "VERSION": case "RESERVED": case "REVISION": case "TRAILING": case "CRC":
      case "CONFLICT": case "REVISION_EXHAUSTED": case "MEMORY": case "INTERNAL":
      case "THREAD": case "CONTEXT": case "STOPPED": case "NATIVE_LIBRARY":
      case "PAYLOAD_ASCII": case "WRITE_UNKNOWN": return true;
      default: return false;
    }
  }
}
