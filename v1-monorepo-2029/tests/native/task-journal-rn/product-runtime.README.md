# Temporary paired-product RN/Hermes journal runtime entry

These sources select a temporary test bundle inside the existing wallet/admin
preview package. The entry first imports that actual product's unchanged index,
so its normal App/UI is registered, then calls the independent public runtime
through real Linking and the existing native journal/shared factory. No test UI,
fixture balance, alternate AppRegistry component or AI tool is registered.

Root explicitly supplies `-I product-build.init.gradle` and
`-PsuperfastJournalProduct=wallet` or `admin` from the matching product Android
root. The init skips included plugin builds, uses beforeProject only for `:app`,
sets the RNGP RegularFileProperty entryFile after the existing React plugin, and
uses AGP finalizeDsl to set `preview.debuggable=true` and append
`-DCMAKE_BUILD_TYPE=Release` to that preview's CMake arguments.
Its AndroidComponents beforeVariants all selector disables non-preview app
variants only during this explicit init invocation. Preview keeps its complete
pipeline; unrelated app variants cannot join its shared CMake configuration
and demand different React Android/Hermes AAR modes.
The Android debug bit permits the temporary same-UID run-as observation; native
C++ stays Release to match the existing release React Android AAR and its
NDEBUG-derived ABI. This does not select a debug dependency or relax native
compiler checks. Package/certificate/version/suffix and persistent
production Gradle/index/manifest files are unchanged. ENTRY_FILE overrides and
a preview excluded from RN bundling are refused. It uses no new plugin/dependency
or SDK, and root builds offline/no-daemon for the already authorized x86 target.
The temporary preview bundle task also declares the imported test directory's
`*.ts`/`*.js` files and the fixed account-proof JSON fixture as explicit inputs.
They are outside RNGP's product-root source tree, so their changes must not be
silently skipped by an up-to-date bundle task.

A normal build without this explicit init does not evaluate the test selection,
include these entry files, disable variants or alter the preview debug bit/native
CMake selection. It is incorrect
to report this test path as executed by the default normal bundle. Test APKs use
the same existing product package and UID, rather than a separate probe package;
actual build, certificate/UID/runtime and filesystem facts must be recorded.

The only gate is the complete initial URI
`superfast-journal-public://run/<nonzero32lowerhex>?phase=create|reopen|inputs`.
Percent escapes, extra query/trailing bytes, alternate casing/paths and a zero ID
do not invoke the public runtime. Real Linking is queried once, then at most three
250 ms delayed rereads if null. Each getter has a 1500 ms timeout; no unbounded loop,
intent subscription, automatic journal retry or output-derived run is added.
Each fresh entry calls the runtime at most once. Runtime rechecks the URI too.
The separate inputs phase only locates a previously failed native invalid-input
group together with actual module/Hermes availability. It does not read or write
the primary/bad-record namespaces or rerun the already passed create groups.
Original expectations and unknown-write stopping remain strict; a diagnostic
packet is evidence of an observed result, not permission to retry a write.

The entry never logs a URI, journal payload, API value or exception detail.
Unexpected initial getter/runtime rejection emits only the fixed prefix
`SUPERFAST_JOURNAL_PUBLIC_ENTRY:` followed by
`{product,result:"failed",errorCode:"INITIAL_URL"|"ENTRY_RUNTIME"}`.
An invalid/unrelated/null initial URI is quiet; failure or missing runtime output
is not successful evidence. The independent runtime owns bounded public JSON
reports and its original native opaque report-ID CAS; no script storage fake or
new provider/signature/network/funds authority is introduced here.

Root will install the temporary paired APKs with replacement, run create until
actual ACK/report, kill only the selected product PID with SIGKILL, and start a
new runtime for reopen. Afterward root restores the saved normal paired APKs and
wallet foreground, preserving userdata, API settings and PIN. These source files
perform no install/ADB/UI/PIN/restore action. The author only reads local RNGP
and AGP API metadata and formats sources; root owns build/run and evidence.

This is real product-UID test transport/shared-factory evidence if actually run,
not complete wallet operation or production financial validation. Same-native-
module unknown-write STOPPED recovery still requires a new module/runtime; secret
custody/signing, trusted chain/account/receipt, funds, full device matrix/power
loss, complete freeze and professional review remain unfinished. The old 406 sources,
dependencies and tests are preserved; Windows delivery remains cancelled.
