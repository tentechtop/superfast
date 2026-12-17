# Actual wallet/admin RN and Hermes journal runtime

`runtime.ts` is a real-device consumer of React Native, Hermes, the registered
`NativeModules.SuperfastTaskJournal`, `createAndroidDeliveryJournal`, and the
unchanged strict shared financial record adapter. It supplies no native stub,
alternate IO implementation, signing tool, network client, or user credentials.
The earlier scripted transport consumer and separate16-case Java probe are not
rerun by these product entry points. The affected scripted Android transport
consumer is updated for protocol2 and is executed separately by root.

The public test entry first registers the normal wallet/admin application,
then calls `runPublicJournalRuntime('wallet'|'admin', uri)` only for this exact
URI shape:

```text
superfast-journal-public://run/<nonzero32lowerhex>?phase=create
superfast-journal-public://run/<same32lowerhex>?phase=reopen
superfast-journal-public://run/<fresh32lowerhex>?phase=inputs
```

Runtime itself repeats the complete match check, including rejecting trailing
newline/extra query data. No/null/non-test URL does nothing. URI text is never
logged. Root generates and preserves a fresh nonsecret namespace and controls
the actual package, Intent, PID, process kill, and rebuild/run evidence. Journal
IDs are derived only by XORing the last namespace byte with fixed tags01 main,
02 bad record,03 native invalid-input namespace,0d inputs report,0e create report,
0f reopen report.
A derived all-zero ID is rejected before any IO. No files/prefs/user data are
enumerated or removed, and no caller path/FD is accepted.

## Complete fixed public data

The existing `wide-transfer` entry in
`tests/vectors/transactions/account-proof-v0.1.json` supplies the original398-byte
envelope and candidate transaction ID. No new signature, key, crypto vector, or
network is generated. Public task identity is `PUBLIC_RN_<runID>`/`signed-step`.
r0 is revision0/signed_durable/attempt0; r1 and r2 are revisions1/2 with
broadcast_unknown/attempts1/2. All use the original complete envelope/ID,
stopSending=false and null proof/receipt. Canonical field order is specified
independently and compared byte-for-byte to native payloads and frozen shared
records. These are public synthetic task records, never a funds permit.

Native returns must have exactly five own data fields, no getters, plain/null
prototype, bounded printable ASCII, safe counters, and fixed/null error metadata.
Missing is false/null/null/false with errorCode=null. A complete native load
must be durable=false; a verified raw CAS ACK alone is durable=true. Shared
results must be complete canonical immutable records with matching namespace,
task/step, original envelope/ID, counter, status and all remaining fields.
Unverified or mismatching native payloads are never included in failure logs.

Current Android transport requires protocolVersion2 and only `loadBytes` and
`compareAndSwapBytes`: exact16 numeric ID bytes and a nullable expected counter
plus the complete printable-ASCII numeric payload array. Each valid outgoing
array is owned and frozen before asynchronous work. The ordinary adapter has
no String-input or protocol1 fallback. The actual runtime also checks that old
native `load` and `compareAndSwap` methods are absent. Native independently
validates type, length, every double value, integer/range/negative-zero bounds,
and ASCII before creating its owned host inputs; JS preparation alone is not
native input validation. The unchanged Java host/JNI/C still operate on their
previous bounded internal records and filesystem format.

2026-10-14 historical protocol1 inputs evidence reported the NUL position as
WRITE_UNKNOWN: native returned revision0/durable=true with a one-character
payload instead of the supplied three-character input. The original failure,
full source snapshots and raw streams remain in
`docs/progress/evidence/android-rn-journal-runtime-2026-10-14/`; they are not
rewritten as passed. Current source sends `[65,0,66]` as actual numeric bytes
and still requires PAYLOAD_ASCII with no record. Its new actual result must be
established by root's separate protocol2 build/run evidence.

## Actual event groups and restart

The separate inputs phase diagnoses the previously failed invalid-input group
after checking actual module/Hermes availability. It never reads or writes the
primary/bad-record namespaces and does not rerun the already passed create
groups. Its fixed packet metadata preserves the original invalid-input
expectations and terminal unknown-write rule. A failed result or an unavailable
report ACK remains a failure; no diagnostic output authorizes a retry.

Create phase evaluates ten bounded groups:

1. Actual HermesInternal presence, filtered public runtime properties, Android,
   registered module protocol2, actual byte methods and absent old String methods.
2. Fresh native exact-five-field absence in all four create namespaces.
3. Strict shared missing result.
4. Strict CAS-null r0 and complete native/shared reads.
5. Strict CAS0 r1 and complete reads.
6. New JS factory's normal query of known r1.
7. Two independent strict JS instances racing expected1/r2: one fulfillment,
   one CONFLICT or WRITE_UNKNOWN rejection, then complete actual native r2 and
   a fresh JS read. Known native CONFLICT does not globally stop Java; the loser
   JS instance may stop. The subsequent raw load must actually show availability.
8. Stale pre-read CONFLICT, with complete record unchanged.
9. Same badID first stores native revision0/canonical r0 plus trailing space;
   strict load and CAS pre-read independently reject noncanonical representation
   with no change. Raw CAS0 then stores native revision1/internal payload revision9;
   strict load and CAS pre-read independently reject counter drift with no change.
10. Native invalid ID, fractional/negative-zero expected values, and numeric NUL
    payload return fixed five-field zero results. Eleven additional ID boundary
    checks cover a trailing byte, String/null elements, null array, negative,
    fractional, NaN, infinite, negative-zero,256 and Boolean bytes. Ten additional payload
    checks cover null/empty/140001-byte arrays, String/null elements, negative,
    fractional, NaN, infinite and255 byte values. These are bounded assertions
    inside this group, not prefilled passed cases. The final exact missing load
    requires no invalid-input record. Inputs phase contains only group1 and this
    group; it is not the full create/reopen acceptance.

After root observes complete report-publication ACK and binds its PID/package,
root SIGKILLs only that product's test process and starts reopen with the same
namespace. Reopen evaluates four groups: actual new Hermes/module; new report
namespace missing; full strict r2 and complete original native r2 read with
durable=false; and native revision1/internal revision9 financial data still
rejected/unchanged. New PID,
new runtime, UID/file owner, APK/ELF/source and actual filesystem are established
by root's external evidence, not by a true boolean invented inside this script.
Process termination is not physical power loss or every IO/crash cut point.

No passed count is prefilled. Each attempted group stores its actual outcome;
errors remain failed. Dependent operations stop after failure. A semantic test
failure can still publish its failed public evaluation if the module remains
usable. Any genuinely unknown native write/IO/globalSTOPPED is terminal: no
retry, reset, reconstruction of the native module, or assumed absence occurs.
A new JS factory alone cannot recover a globally stopped/inactivated native
module; the earlier scripted recovery example had a still-usable scripted port.

## Durable evaluation report and bounded console summary

The completed detailed evaluation JSON is stored once through the real native
CAS at inputs-report, create-report or reopen-report ID, expected null. The complete returned
payload/revision0/durable ACK is compared. The report's own bytes contain the
evaluation result; publication ACK is kept outside those bytes to avoid a
self-referential result and a second write. A failed/unknown publication is not
retried and cannot produce an overall passed result.

Runtime emits exactly one special public summary prefix:

```text
SUPERFAST_PUBLIC_RN_JOURNAL:
```

It carries product/phase/runID, engine, actual counts and case observations,
scoped false authority flags, report ID/payload length and publication outcome.
Full signature/native/shared records remain in the detailed stored report;
the console uses verified counters/durability/length/race/error observations.
Invalid-input diagnostics retain a fixed position label before each native call,
the complete validated public packet before ACK-association checks, and any
fixed RuntimeFailure code inside CAS catch. Console includes only packet
booleans, counter, fixed error and payload length, all entered labels, and the
last four observed packets. Detailed public packets remain in the report if
publication is safe and acknowledged. None of this changes WRITE_UNKNOWN,
terminal stop or the no-retry rule.
If the summary would exceed3500 characters, detailed per-case observations are
omitted; a second reduction keeps failed case metadata and the input diagnosis.
`caseDetailsStoredInReport` is true only after an actual publication ACK. No stack,
platform cause/path, user URI, API setting, PIN,
wallet secret, or unverified payload is logged. Module absence can produce only
a fixed failed console report and no false native ACK.

The entry's separate fixed failure prefix is
`SUPERFAST_JOURNAL_PUBLIC_ENTRY:`; it reports INITIAL_URL/ENTRY_RUNTIME failures
only and never substitutes for this runtime report.

## Root-only execution and limits

The explicit temporary product init sets the Android preview debug bit for
same-UID run-as observation while selecting native `CMAKE_BUILD_TYPE=Release`.
That explicit init enables only the app preview variant, retaining its complete
pipeline and excluding unrelated app variants from shared CMake configuration.
Native RN headers therefore match the existing release React Android AAR and
its NDEBUG-derived ABI. It does not download a debug dependency or relax
compiler checks. A normal product build without that init keeps its original
entry and build configuration; it has not executed this test runtime path.

The source author does not build, test, install, use ADB or operate a device.
Root performs the single scoped real product build/run, captures source/tools/
APK/ELF/Hermes/process/UID and original streams, and reads only these explicitly
public namespace records from the actual package's0700 host child under noBackup.
Record CRC/native format are reused, not independently implemented here.

Actual runtime results are separate from old scripted/native component results.
Native complete financial validation is still absent: native ASCII storage is
opaque, while shared JS performs the strict structure/identity checks. No
signature validity, trusted account state/finality, user transaction authority,
submitting/broadcasting, custody, real funds, anti-rollback/fencing, all IO cuts,
physical power loss, other platforms, complete F8 freeze or professional security
acceptance follows. Windows build/packaging/toolchain cancellation remains.
