# Public Android Java/JNI task-journal host probe

This is a separate debuggable, test-only diagnostic APK, package
`com.superfast.taskjournalprobe`. It has no Activity, launcher, service, network
permission, shared UID, wallet operation, or caller-selected file path. Its only
exported component is `.ProbeReceiver`, protected by `android.permission.DUMP`
and invoked explicitly. Root must verify that the actual shell on the selected
emulator holds that permission and inspect the built manifest/resources; a
source declaration alone does not establish runtime access control.

All inputs are fixed public synthetic printable ASCII. They are **not** financial
DeliveryRecord values, signed transactions, restored permission, wallet data, or
secrets. No CRC, CAS, or journal format implementation is copied into the probe.
Its only journal implementation is the new
`com.superfast.taskjournal.NativeTaskJournal` host calling the original C library.

## Fixed host and result boundary

The fixed candidate API is `NativeTaskJournal(Context)`, `load(String ID)`, and
`compareAndSwap(String ID, Long expectedRevision, String payload)`. Context
selects the application credential `no_backup` child of canonical `getDataDir()`,
then fixed `superfast-task-journal-v1`, without caller paths or file descriptors.
The framework noBackup directory may normally be0771; the probe neither assumes
it is0700 nor changes it. Only the fixed host child must be0700. The probe records its
own actual `Process.myUid()/myPid()`, package UID, noBackup directory stat, and
record UID/mode/type/link count. These are APP-process observations; root's
shell or `run-as` inspection is separate supporting evidence.

The Java Result has exactly five public final fields: `present`, `revision`,
`payload`, `durable`, `errorCode`. The probe checks the immutable shape and puts
error metadata outside a four-field record projection. That projection is
exactly `present/revision/payload/durable`; missing is false/null/null/false,
successful load has durable=false, and only a complete actual CAS ACK has
durable=true. Every fixed error is checked together with all four zero fields.
This observation conversion does **not** connect the unmodified TypeScript
four-field port, strict financial adapter, React Native, or wallet products.

The receiver's main-thread call must return THREAD before JNI work; every real
native test runs on a worker. There is one worker and at most one queued job.
No request supplies paths or arbitrary payloads. A request has exactly one
extra, `runID`:32 lowercase hex characters representing a nonzero public test
namespace. Root supplies a fresh namespace. Fixed suffixes01/02/03/fe reserve
independent test IDs; no old record is deleted or silently reused.

## Sixteen meaningful cases

RUN_SUITE has fourteen groups:

1. Main-thread THREAD rejection with the complete zero record.
2. Real APP UID/credential noBackup placement and fixed-child0700 policy, debug-only backup configuration,
   no Activity/INTERNET/shared UID, and exact immutable Result shape.
3. Missing record's exact four-field projection.
4. Create revision0 with full payload and actual durable ACK/file policy.
5. Update revision1 with full payload and actual durable ACK.
6. New host reopen with complete payload/revision and durable=false.
7. Stale CONFLICT with byte-for-byte unchanged real file and unchanged record.
8. Uppercase, wrong-length, and all-zero ID rejection.
9. Negative and above-safe signed Long expected-revision rejection.
10. Embedded NUL rejection before modified-UTF JNI conversion.
11. Non-ASCII, unpaired surrogate, and oversized Unicode length precedence.
12. Null, empty, and140001-byte ASCII length rejection.
13. Exact140000-byte ASCII round trip and preservation of an old immutable
    result after a later update; large payloads are compared in-process rather
    than emitted into evidence.
14. Two independently constructed hosts in two actual simultaneous threads,
    both expecting revision0: exactly one ACK, and the other explicit BUSY or
    CONFLICT. The two counts remain separate; after joining, a stale operation
    must specifically return CONFLICT. The final real file/record matches the
    winning complete payload at revision1, and the old seed result remains intact.

Two separate root-controlled child phases complete the sixteen cases:
CHILD_PREPARE writes fixed `PUBLIC_TEST_CHILD_ACK_v1` at revision0 and returns
the full actual durable record plus pid/UID; CHILD_REOPEN checks that same full
record at revision0 with durable=false. Root waits for the complete ACK, kills
only that diagnostic package's reported process, then starts CHILD_REOPEN.
This proves only the observed process-kill/reopen behavior, not physical power
loss or every crash cut point. The child's report cannot be fabricated by the
reopen phase.

## Root-only build and execution

The sources have not been compiled, installed, or run by their author. Root
uses the existing SDK36 `android.jar`, javac/d8/aapt2/apksigner and existing
NDK/CMake outputs. No dependency/toolchain installation is needed. Compile the
new host and ProbeReceiver together, package the actual JNI library as
`lib/x86_64/libsuperfast_task_journal_jni.so` for the selected existing API36
x86_64 emulator, and copy `backup_rules.xml` to build resources
`res/xml/backup_rules.xml`. Manifest target SDK36/min24 is diagnostic only.
The source resource is `tests/native/task-journal-jni/backup_rules.xml`; copy it
to the build resource tree without changing it. `extractNativeLibs=true` permits
actual ABI library extraction from the APK; `testOnly=true` requires diagnostic
installation with `adb install -t`. ELF16KB link attributes and actual device
page size must be recorded separately, without claiming a4KB emulator is16KB.
Root binds actual source/tool/ELF/APK hashes and preserves both build/run streams.

Use explicit broadcasts with no path/payload extras:

```text
adb -s emulator-5554 shell am broadcast -f 0x20 -n com.superfast.taskjournalprobe/.ProbeReceiver -a com.superfast.taskjournalprobe.RUN_SUITE --es runID <fresh-public-32hex>
adb -s emulator-5554 shell am broadcast -f 0x20 -n com.superfast.taskjournalprobe/.ProbeReceiver -a com.superfast.taskjournalprobe.CHILD_PREPARE --es runID <same-public-32hex>
adb -s emulator-5554 shell am broadcast -f 0x20 -n com.superfast.taskjournalprobe/.ProbeReceiver -a com.superfast.taskjournalprobe.CHILD_REOPEN --es runID <same-public-32hex>
```

Replace the serial only with the actually selected authorized emulator; do not
operate an attached physical phone. The ordered broadcast returns result JSON
and a result code. The same public report is written to fixed
`no_backup/probe-result.json`, mode0600, for root's `run-as` capture. A rejected
request or worker overflow has a fixed error and does not become a successful
report. Reports include complete small records and scoped public metadata;
platform exception messages and payloads from rejected inputs are never logged.

Root checks wallet foreground before/after and never launches or modifies it.
There is no Activity to move it aside. Root must identify the diagnostic PID
from CHILD_PREPARE and verify its package identity before any kill; no wildcard
kill or device reset/wipe is part of these steps. A failure remains saved as
failure; do not patch expected codes or remove a valid case to obtain success.

`allowBackup=false` and legacy `fullBackupContent=false` are explicit. Android31+
data-extraction rules exclude all five eligible domains for cloud backup and
device transfer; actual data is additionally in the framework noBackup directory.
These are configuration/placement observations, not an actual cloud-backup,
restore, device-transfer, confidentiality, or production security acceptance.

The old126 C tests, old delivery/crypto/golden suites, physical power failure,
all I/O cuts, hardlink guard gaps, rollback/fencing, actual secret custody,
shared financial adapter/RN/product integration, signing/chain/funds, other
platforms, complete F8 freeze, and professional review remain separate and
unestablished. Debuggable probe policy is not a production wallet policy.
Windows builds, packaging, and toolchain installation remain canceled.
