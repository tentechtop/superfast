# Android delivery-journal RN transport consumer

This consumer tests the new `createAndroidDeliveryJournal(identity)` transport
in `packages/wallet-ui/src/deliveryJournalAndroid.ts`, together with the existing
strict shared record adapter. It does not install a diagnostic APK or operate a
device. `react-native` is an explicitly scripted in-memory require stub; these
results cannot establish Java/JNI/fsync, product UID, signature validity, trusted
receipt, or funds authority.

The existing public `wide-transfer` fixture from
`tests/vectors/transactions/account-proof-v0.1.json` supplies complete envelope
and candidate transaction ID bytes. Its crypto is not regenerated or reverified
by a new signature implementation. Existing parsing/record validators execute
only as dependencies of this new transport composition; their old suites are
not replayed. The consumer specifies the complete public financial record's
canonical field order independently, rather than using root's serializer as
its expected-value oracle.

## New scoped checks

[`wallet-delivery-android.test.cjs`](../../wallet-delivery-android.test.cjs) uses
the installed Babel RN preset in memory, with configuration files disabled. It
loads only the new transport and its actual shared source dependencies in the
same JS realm. A require stub supplies Platform/NativeModules; it neither loads
the real RN runtime nor writes transpilation output or changes tsconfig.

Seven groups exercise the new boundary:

- Exact five-field native success/missing packets become the shared four-field
  port, with complete create/update/reopen record/payload/counter comparisons
  and returned immutable data ownership.
- Trusted RN module/version/method getters are resolved exactly once; the
  native methods and original `this` remain captured after module mutation.
- Non-Android, missing module/methods, incorrect protocol version, and trusted
  module resolution errors reject before native calls. Invalid shared identity
  remains the existing `INVALID_ID` result.
- Untrusted load packets reject extra/symbol/missing/accessor fields, custom
  prototypes, wrong bool/null/counter/payload/durable values, or native error.
  Accessor counters prove getters were not invoked. Load failures are
  `UNAVAILABLE`, with sanitized fixed errors and no manufactured ACK.
- Exact null-prototype packets remain supported without relaxing record checks.
- Transport-legal ASCII payloads with foreign task identity, duplicate/reordered
  fields, trailing whitespace, or native/payload revision drift are rejected
  by the reused strict shared validation before any CAS.
- Every failed/incomplete/erroneous CAS is `WRITE_UNKNOWN`, including native
  conflict, IO, promise rejection, and malformed/accessor ACKs. The same journal
  then returns `STOPPED` without further native calls. A new instance loads a
  complete record that the scripted store saved before its bad ACK, preserving
  unknown-completion semantics instead of assuming nothing was written.

The scripted CAS fixture models a comparison/storage event; it is not a real
atomic native write. The complete stored public record is checked, while no
network/send/signing tool is registered. The five-to-four projection keeps the
native `errorCode` metadata outside the shared data object; successful metadata
must be null, and load must never present a read as a new durable write ACK.

## Root-only execution and evidence

The author writes/formats source only, without test/build/ADB execution. Root
binds actual source/fixture/tool inputs, saves original command/stdout/stderr,
and executes this new consumer only:

```text
node --test tests/wallet-delivery-android.test.cjs
```

No source generation or additional dependency installation is needed. The
root runner's actual saved exit code and named cases establish the scoped
script result. Neither this README nor a successful scripted result establishes
that the real module is registered, its product lifecycle is correct, or the
Android app actually persisted the complete financial record.

The separate Java/JNI APP-UID/noBackup probe's real platform evidence must remain
separate. Native validation of financial DeliveryRecord/revision/identity,
actual RN product runtime, JNI/native error and unknown-write handling through
that runtime, signatures/trusted final receipts, full wallet task recovery,
funds, other platforms, full F8 freeze and professional review remain pending.
Old67 delivery, old126 C, old strict adapter, crypto and golden suites are not
rerun by this command. Windows packaging/build/toolchain cancellation remains.
