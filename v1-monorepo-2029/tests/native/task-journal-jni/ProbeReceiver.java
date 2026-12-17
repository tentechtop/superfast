package com.superfast.taskjournalprobe;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Looper;
import android.os.Process;
import android.system.Os;
import android.system.StructStat;
import com.superfast.taskjournal.NativeTaskJournal;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Public diagnostic receiver only; no wallet, UI, paths, secrets or funds operations. */
public final class ProbeReceiver extends BroadcastReceiver {
  public static final String RUN_SUITE = "com.superfast.taskjournalprobe.RUN_SUITE";
  public static final String CHILD_PREPARE = "com.superfast.taskjournalprobe.CHILD_PREPARE";
  public static final String CHILD_REOPEN = "com.superfast.taskjournalprobe.CHILD_REOPEN";
  private static final String PACKAGE = "com.superfast.taskjournalprobe";
  private static final String REPORT_NAME = "probe-result.json";
  private static final String HOST_CHILD = "superfast-task-journal-v1";
  private static final String CHILD_PAYLOAD = "PUBLIC_TEST_CHILD_ACK_v1";
  private static final long SAFE = 9007199254740991L;
  private static final ThreadPoolExecutor WORKER = new ThreadPoolExecutor(
      1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<Runnable>(1),
      runnable -> {
        Thread thread = new Thread(runnable, "public-task-journal-probe");
        thread.setDaemon(true);
        return thread;
      }, new ThreadPoolExecutor.AbortPolicy());

  @Override public void onReceive(Context context, Intent intent) {
    final PendingResult pending = goAsync();
    final String action;
    final String runID;
    try {
      check(intent != null && intent.getComponent() != null, "PROBE_EXPLICIT_COMPONENT");
      check(PACKAGE.equals(intent.getComponent().getPackageName())
          && ProbeReceiver.class.getName().equals(intent.getComponent().getClassName()), "PROBE_COMPONENT");
      action = intent.getAction();
      check(RUN_SUITE.equals(action) || CHILD_PREPARE.equals(action) || CHILD_REOPEN.equals(action), "PROBE_ACTION");
      Bundle extras = intent.getExtras();
      check(extras != null && extras.keySet().size() == 1 && extras.containsKey("runID"), "PROBE_EXTRAS");
      Object raw = extras.get("runID");
      check(raw instanceof String, "PROBE_RUN_ID_TYPE");
      runID = (String) raw;
      check(validID(runID), "PROBE_RUN_ID");
    } catch (Throwable failure) {
      finish(pending, rejected(fixedFailure(failure)));
      return;
    }
    final Context app = context.getApplicationContext();
    final NativeTaskJournal.Result mainGuard = RUN_SUITE.equals(action)
        ? new NativeTaskJournal(app).load(id(runID, "01")) : null;
    try {
      WORKER.execute(() -> {
        JSONObject report;
        try {
          report = execute(app, action, runID, mainGuard);
          writeReport(app, report);
        } catch (Throwable failure) {
          report = rejected(fixedFailure(failure));
        }
        finish(pending, report);
      });
    } catch (RejectedExecutionException full) {
      finish(pending, rejected("PROBE_QUEUE_FULL"));
    }
  }

  private static boolean validID(String value) {
    if (value == null || value.length() != 32) return false;
    boolean nonzero = false;
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
      if (c != '0') nonzero = true;
    }
    return nonzero;
  }

  // Fixed public test suffixes, no caller path/filename. Every suffix is nonzero.
  private static String id(String runID, String suffix) { return runID.substring(0, 30) + suffix; }
  private static void check(boolean condition, String code) { if (!condition) throw new AssertionError(code); }
  private static String fixedFailure(Throwable failure) {
    String message = failure instanceof AssertionError ? failure.getMessage() : null;
    return message != null && message.matches("PROBE_[A-Z_]{1,60}") ? message : "PROBE_UNEXPECTED_EXCEPTION";
  }

  private interface TestBody { JSONObject run() throws Exception; }
  private static void test(JSONArray cases, String caseID, TestBody body) throws Exception {
    JSONObject row = new JSONObject().put("id", caseID);
    try { row.put("actual", body.run()).put("result", "passed"); }
    catch (Throwable failure) { row.put("result", "failed").put("errorCode", fixedFailure(failure)); }
    cases.put(row);
  }

  /** Status is separate: the data projection has exactly the adapter's four fields. */
  private static JSONObject packet(NativeTaskJournal.Result value) throws Exception {
    check(value != null, "PROBE_NULL_RESULT");
    return new JSONObject().put("present", value.present)
        .put("revision", value.revision == null ? JSONObject.NULL : value.revision)
        .put("payload", value.payload == null ? JSONObject.NULL : value.payload)
        .put("durable", value.durable);
  }

  private static JSONObject zero(NativeTaskJournal.Result value, String expectedCode) throws Exception {
    check(value != null && expectedCode.equals(value.errorCode), "PROBE_ERROR_CODE");
    check(!value.present && value.revision == null && value.payload == null && !value.durable, "PROBE_FAILURE_ZERO");
    return new JSONObject().put("errorCode", value.errorCode).put("record", packet(value));
  }

  private static JSONObject present(NativeTaskJournal.Result value, long revision, String payload, boolean durable) throws Exception {
    check(value != null && value.errorCode == null && value.present, "PROBE_PRESENT_RESULT");
    check(value.revision != null && value.revision.longValue() == revision, "PROBE_REVISION");
    check(payload.equals(value.payload), "PROBE_COMPLETE_PAYLOAD");
    check(value.durable == durable, "PROBE_DURABLE");
    return packet(value);
  }

  private static File recordFile(Context app, String journalID) { return new File(new File(app.getNoBackupFilesDir(), HOST_CHILD), "task-" + journalID + ".sft"); }
  private static byte[] fileBytes(File file) throws Exception {
    try (FileInputStream input = new FileInputStream(file); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
      byte[] buffer = new byte[4096];
      int count;
      while ((count = input.read(buffer)) != -1) {
        check(output.size() + count <= 140044, "PROBE_FILE_BUDGET");
        output.write(buffer, 0, count);
      }
      return output.toByteArray();
    }
  }

  private static JSONObject filePolicy(Context app, String journalID) throws Exception {
    StructStat stat = Os.lstat(recordFile(app, journalID).getAbsolutePath());
    check(stat.st_uid == Process.myUid(), "PROBE_RECORD_UID");
    check((stat.st_mode & 0777) == 0600 && (stat.st_mode & 0170000) == 0100000 && stat.st_nlink == 1, "PROBE_RECORD_POLICY");
    return new JSONObject().put("uid", stat.st_uid).put("mode", stat.st_mode & 0777)
        .put("links", stat.st_nlink).put("bytes", stat.st_size);
  }

  private static String repeated(char value, int count) { char[] chars = new char[count]; Arrays.fill(chars, value); return new String(chars); }

  private static JSONObject execute(Context app, String action, String runID, NativeTaskJournal.Result mainGuard) throws Exception {
    check(Looper.myLooper() != Looper.getMainLooper(), "PROBE_WORKER_THREAD");
    check(app != null && PACKAGE.equals(app.getPackageName()), "PROBE_PACKAGE");
    final String base = id(runID, "01");
    final NativeTaskJournal host = new NativeTaskJournal(app);
    final JSONArray cases = new JSONArray();
    JSONObject report = new JSONObject().put("format", "superfast.android.task-journal-jni-probe.v1")
        .put("action", action).put("runID", runID).put("packageName", app.getPackageName())
        .put("pid", Process.myPid()).put("uid", Process.myUid())
        .put("reportName", REPORT_NAME).put("cases", cases)
        .put("scope", new JSONObject().put("publicSyntheticOnly", true).put("financialDeliveryRecord", false)
            .put("sharedAdapterIntegrated", false).put("signingAuthorized", false).put("fundsAuthorized", false)
            .put("physicalPowerLossTested", false));
    if (CHILD_PREPARE.equals(action) || CHILD_REOPEN.equals(action)) {
      final String childID = id(runID, "fe");
      report.put("journalID", childID);
      test(cases, CHILD_PREPARE.equals(action) ? "child_prepare_ack" : "child_reopen_full_record", () -> {
        NativeTaskJournal.Result result = CHILD_PREPARE.equals(action)
            ? host.compareAndSwap(childID, null, CHILD_PAYLOAD) : host.load(childID);
        JSONObject record = present(result, 0L, CHILD_PAYLOAD, CHILD_PREPARE.equals(action));
        report.put("record", record);
        return new JSONObject().put("record", record).put("file", filePolicy(app, childID));
      });
    } else {
      test(cases, "main_thread_rejected_before_jni", () -> zero(mainGuard, "THREAD"));
      test(cases, "actual_app_uid_nobackup_backup_configuration", () -> {
        ApplicationInfo info = app.getApplicationInfo();
        check(Process.myUid() == info.uid && Process.myUid() >= 10000 && Process.myUid() != 2000, "PROBE_APP_UID");
        check(!app.isDeviceProtectedStorage(), "PROBE_CREDENTIAL_CONTEXT");
        File directory = app.getNoBackupFilesDir();
        check(directory.getCanonicalFile().equals(new File(app.getDataDir(), "no_backup").getCanonicalFile()), "PROBE_NOBACKUP_CHILD");
        StructStat stat = Os.lstat(directory.getAbsolutePath());
        check(stat.st_uid == Process.myUid() && (stat.st_mode & 0002) == 0
            && (stat.st_mode & 0170000) == 0040000, "PROBE_DIRECTORY_POLICY");
        NativeTaskJournal.Result initial = host.load(base);
        check(initial.errorCode == null && !initial.present && initial.revision == null
            && initial.payload == null && !initial.durable, "PROBE_FRESH_HOST_NAMESPACE");
        File child = new File(directory, HOST_CHILD);
        StructStat childStat = Os.lstat(child.getAbsolutePath());
        check(childStat.st_uid == Process.myUid() && (childStat.st_mode & 0777) == 0700
            && (childStat.st_mode & 0170000) == 0040000, "PROBE_HOST_CHILD_POLICY");
        check((info.flags & ApplicationInfo.FLAG_ALLOW_BACKUP) == 0, "PROBE_BACKUP_DISABLED");
        check((info.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0, "PROBE_DEBUG_ONLY");
        PackageInfo pkg = app.getPackageManager().getPackageInfo(PACKAGE, PackageManager.GET_PERMISSIONS | PackageManager.GET_ACTIVITIES);
        check(pkg.sharedUserId == null && (pkg.activities == null || pkg.activities.length == 0), "PROBE_NO_SHARED_UID_OR_ACTIVITY");
        if (pkg.requestedPermissions != null) for (String permission : pkg.requestedPermissions)
          check(!"android.permission.INTERNET".equals(permission), "PROBE_NO_INTERNET");
        Set<String> fields = new HashSet<>();
        for (Field field : NativeTaskJournal.Result.class.getFields()) {
          check(Modifier.isFinal(field.getModifiers()) && !Modifier.isStatic(field.getModifiers()), "PROBE_IMMUTABLE_RESULT");
          fields.add(field.getName());
        }
        check(fields.equals(new HashSet<>(Arrays.asList("present", "revision", "payload", "durable", "errorCode"))), "PROBE_RESULT_FIVE_FIELDS");
        return new JSONObject().put("directory", directory.getAbsolutePath()).put("uid", stat.st_uid)
            .put("mode", stat.st_mode & 0777).put("hostChild", child.getAbsolutePath())
            .put("hostChildMode", childStat.st_mode & 0777).put("hostChildUid", childStat.st_uid)
            .put("allowBackup", false).put("resultFields", fields.size());
      });
      test(cases, "missing_exact_four_data_fields", () -> {
        NativeTaskJournal.Result result = host.load(base);
        check(result.errorCode == null && !result.present && result.revision == null && result.payload == null && !result.durable, "PROBE_MISSING_RECORD");
        JSONObject record = packet(result);
        check(record.length() == 4, "PROBE_PACKET_FOUR_FIELDS");
        return record;
      });
      test(cases, "create_revision0_complete_ack", () -> new JSONObject()
          .put("record", present(host.compareAndSwap(base, null, "PUBLIC_TEST_CREATE_0"), 0L, "PUBLIC_TEST_CREATE_0", true))
          .put("file", filePolicy(app, base)));
      test(cases, "update_revision1_complete_ack", () -> present(host.compareAndSwap(base, 0L, "PUBLIC_TEST_UPDATE_1"), 1L, "PUBLIC_TEST_UPDATE_1", true));
      test(cases, "new_host_reopen_is_not_new_ack", () -> present(new NativeTaskJournal(app).load(base), 1L, "PUBLIC_TEST_UPDATE_1", false));
      test(cases, "stale_conflict_exact_file_unchanged", () -> {
        byte[] before = fileBytes(recordFile(app, base));
        JSONObject failure = zero(host.compareAndSwap(base, 0L, "PUBLIC_TEST_STALE"), "CONFLICT");
        check(Arrays.equals(before, fileBytes(recordFile(app, base))), "PROBE_CONFLICT_FILE_CHANGED");
        present(host.load(base), 1L, "PUBLIC_TEST_UPDATE_1", false);
        return failure.put("completeFileUnchanged", true).put("fileBytes", before.length);
      });
      test(cases, "strict_lowercase16byte_nonzero_id", () -> {
        JSONArray values = new JSONArray();
        values.put(zero(host.load("AA" + repeated('0', 30)), "JOURNAL_ID"));
        values.put(zero(host.load(base.substring(1)), "JOURNAL_ID"));
        values.put(zero(host.load(repeated('0', 32)), "JOURNAL_ID"));
        return new JSONObject().put("attempts", values);
      });
      test(cases, "signed_long_expected_safe_range", () -> new JSONObject().put("attempts", new JSONArray()
          .put(zero(host.compareAndSwap(base, -1L, "PUBLIC_TEST_INVALID"), "EXPECTED"))
          .put(zero(host.compareAndSwap(base, SAFE + 1L, "PUBLIC_TEST_INVALID"), "EXPECTED"))));
      test(cases, "embedded_nul_rejected_before_modified_utf_jni", () -> zero(host.compareAndSwap(base, 1L, "A" + (char) 0 + "B"), "PAYLOAD_ASCII"));
      test(cases, "nonascii_and_surrogate_rejected", () -> new JSONObject().put("attempts", new JSONArray()
          .put(zero(host.compareAndSwap(base, 1L, "caf" + (char) 0x00e9), "PAYLOAD_ASCII"))
          .put(zero(host.compareAndSwap(base, 1L, String.valueOf((char) 0xd800)), "PAYLOAD_ASCII"))
          .put(zero(host.compareAndSwap(base, 1L, repeated((char) 0x00e9, 140001)), "PAYLOAD_LENGTH"))));
      test(cases, "ascii_length_null_empty_over_budget", () -> new JSONObject().put("attempts", new JSONArray()
          .put(zero(host.compareAndSwap(base, 1L, null), "PAYLOAD_LENGTH"))
          .put(zero(host.compareAndSwap(base, 1L, ""), "PAYLOAD_LENGTH"))
          .put(zero(host.compareAndSwap(base, 1L, repeated('X', 140001)), "PAYLOAD_LENGTH"))));
      test(cases, "maximum_ascii_complete_payload_and_owned_results", () -> {
        String maximum = repeated('X', 140000);
        String maximumID = id(runID, "02");
        NativeTaskJournal.Result ack = host.compareAndSwap(maximumID, null, maximum);
        present(ack, 0L, maximum, true);
        present(new NativeTaskJournal(app).load(maximumID), 0L, maximum, false);
        check(fileBytes(recordFile(app, maximumID)).length == 140044, "PROBE_MAX_FILE_LENGTH");
        NativeTaskJournal.Result second = host.compareAndSwap(maximumID, 0L, "PUBLIC_TEST_MAX_NEXT");
        present(second, 1L, "PUBLIC_TEST_MAX_NEXT", true);
        present(ack, 0L, maximum, true);
        return new JSONObject().put("payloadBytes", maximum.length()).put("completePayloadMatched", true)
            .put("oldResultIntactAfterUpdate", true).put("newRecord", packet(second));
      });
      test(cases, "two_instances_real_cas_one_ack_busy_or_conflict", () -> race(app, runID));
      check(cases.length() == 14, "PROBE_CASE_COUNT");
    }
    int passed = 0;
    for (int i = 0; i < cases.length(); i++) if ("passed".equals(cases.getJSONObject(i).getString("result"))) passed++;
    report.put("result", passed == cases.length() ? "passed" : "failed")
        .put("caseCount", cases.length()).put("passed", passed).put("failed", cases.length() - passed);
    return report;
  }

  private static JSONObject race(Context app, String runID) throws Exception {
    String journalID = id(runID, "03");
    NativeTaskJournal first = new NativeTaskJournal(app);
    NativeTaskJournal second = new NativeTaskJournal(app);
    NativeTaskJournal.Result seed = first.compareAndSwap(journalID, null, "PUBLIC_TEST_RACE_SEED");
    present(seed, 0L, "PUBLIC_TEST_RACE_SEED", true);
    final NativeTaskJournal[] hosts = {first, second};
    final String[] payloads = {"PUBLIC_TEST_RACE_A", "PUBLIC_TEST_RACE_B"};
    final NativeTaskJournal.Result[] values = new NativeTaskJournal.Result[2];
    final CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1), done = new CountDownLatch(2);
    for (int i = 0; i < 2; i++) {
      final int index = i;
      Thread thread = new Thread(() -> {
        ready.countDown();
        try { if (start.await(2, TimeUnit.SECONDS)) values[index] = hosts[index].compareAndSwap(journalID, 0L, payloads[index]); }
        catch (Throwable ignored) { /* A null result below is an explicit failure, never a fake ACK. */ }
        finally { done.countDown(); }
      }, "public-cas-contender-" + i);
      thread.setDaemon(true);
      thread.start();
    }
    check(ready.await(2, TimeUnit.SECONDS), "PROBE_RACE_START_TIMEOUT");
    start.countDown();
    check(done.await(5, TimeUnit.SECONDS), "PROBE_RACE_RESULT_TIMEOUT");
    int acks = 0, busy = 0, conflict = 0;
    String winner = null;
    JSONArray outcomes = new JSONArray();
    for (int i = 0; i < 2; i++) {
      NativeTaskJournal.Result value = values[i];
      check(value != null, "PROBE_RACE_NO_RESULT");
      if (value.errorCode == null) {
        outcomes.put(new JSONObject().put("record", present(value, 1L, payloads[i], true)).put("errorCode", JSONObject.NULL));
        winner = payloads[i]; acks++;
      } else if ("BUSY".equals(value.errorCode)) { outcomes.put(zero(value, "BUSY")); busy++; }
      else if ("CONFLICT".equals(value.errorCode)) { outcomes.put(zero(value, "CONFLICT")); conflict++; }
      else throw new AssertionError("PROBE_RACE_UNEXPECTED_CODE");
    }
    check(acks == 1 && busy + conflict == 1, "PROBE_RACE_ACK_EXACTLY_ONE");
    JSONObject current = present(new NativeTaskJournal(app).load(journalID), 1L, winner, false);
    present(seed, 0L, "PUBLIC_TEST_RACE_SEED", true);
    zero(first.compareAndSwap(journalID, 0L, "PUBLIC_TEST_AFTER_RACE_STALE"), "CONFLICT");
    return new JSONObject().put("ackCount", acks).put("busyCount", busy).put("conflictCount", conflict)
        .put("outcomes", outcomes).put("record", current).put("seedResultIntact", true)
        .put("file", filePolicy(app, journalID));
  }

  private static void writeReport(Context app, JSONObject report) throws Exception {
    File file = new File(app.getNoBackupFilesDir(), REPORT_NAME);
    byte[] bytes = report.toString().getBytes(StandardCharsets.UTF_8);
    check(bytes.length <= 65536, "PROBE_REPORT_BUDGET");
    try (FileOutputStream output = new FileOutputStream(file, false)) {
      output.write(bytes);
      output.getFD().sync();
    }
    Os.chmod(file.getAbsolutePath(), 0600);
  }

  private static JSONObject rejected(String code) {
    try { return new JSONObject().put("result", "rejected").put("errorCode", code); }
    catch (Exception impossible) { throw new AssertionError("PROBE_JSON"); }
  }
  private static void finish(PendingResult pending, JSONObject report) {
    try {
      pending.setResultCode("passed".equals(report.optString("result")) ? 0 : 1);
      pending.setResultData(report.toString());
    } finally { pending.finish(); }
  }
}
