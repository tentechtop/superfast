# Android task journal trusted host

`com.superfast.taskjournal.NativeTaskJournal` exposes only synchronous worker
load/CAS over a fixed0700 child of the application's credential-protected
`noBackupFilesDir`, named `superfast-task-journal-v1`.
The caller supplies an exact nonzero lowercase 32-hex journal ID and non-secret
ASCII bytes. No public directory/FD, RN module or transaction tool is registered.

Only framework Context paths are canonicalized for Android's system user0 alias.
The JNI host uses O_PATH search-only intermediate traversal and NOFOLLOW final
opens, checks framework parents' actual UID/GID/non-others-write policy (not a
false0700 claim), and pins its fixed child at exact0700/current UID. Only a child
created by this call may be chmodded after named/pinned inode checks; existing
bad children are refused, and framework parent permissions are never changed.
App-data and noBackup parent entries are synced before delegating to unchanged
`tj_load`/`tj_compare_and_swap`. Parent installation/ancestor
stability, same-UID malicious writers and actual power-loss remain limitations.

Returned immutable `Result` has exactly `present/revision/payload/durable/errorCode`.
Load is never a new durable ACK. CAS returns ACK only after old C success, exact
output association and FD close. All ordinary failures have fixed codes and zero
record fields; ambiguous CAS results stop that host. Create a new host and load
the file to investigate, with no blind retry or recovery approval.

JNI owns bounded input copies and releases pins before file IO. It prepares CAS
output before IO where possible; VM/resource failure cannot prove a write did
not occur. ASCII validation does not validate financial JSON or detect secrets.
The existing shared DeliveryRecord adapter and product port remain to be wired.

New CMake builds only `libsuperfast_task_journal_jni.so`, PIC C99 with warnings as
errors, API24 x86_64/arm64-v8a and a16KB page-compatible link target. No old CMake,
C core, locks, products, dependency lock or vectors are changed. The author does
not configure/build/run/install or use ADB. Root owns actual ELF/probe APP-UID
checks. The independent probe is public synthetic test data, separate from the
wallet app; backup config inspection is not an actual cloud restore test.

See [full candidate contract](../../../docs/protocol-freeze/android-task-journal-host-candidate.md).
Native signing/custody, strict financial records, real chain receipts/funds,
RN/product integration, iOS, IO injection/power loss, anti-rollback and complete
freeze/professional review remain unaccepted. Windows delivery remains cancelled.
