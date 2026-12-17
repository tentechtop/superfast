# Android opaque task-journal RN bridge

`SuperfastTaskJournalPackage` lazily exposes `SuperfastTaskJournal` through the
existing RN0.84 legacy-module interoperability. Constants contain only
`protocolVersion:2`; metadata/module construction does not obtain Context paths,
create a journal directory, load JNI or perform IO. No codegen/TurboModule claim,
new dependency, wallet key, signer, broadcaster or financial decoder is added.

The only asynchronous methods are `loadBytes(idBytes,Promise)` and
`compareAndSwapBytes(idBytes,nullableDoubleExpected,payloadBytes,Promise)`.
There is no raw String input method, hex String frame or protocol1 fallback.
The input ID is an array of exactly16 finite integer bytes0..255, excluding
negative zero and requiring at least one nonzero byte. Payload is an array of
1..140000 finite integer bytes20..7e; strings, null/hole elements, NUL, negative
zero, NaN, infinity and fractions are refused. Expected is null or an integer
0..9007199254740991, excluding negative zero, NaN, infinity and fractions.

ID validation and owned lowercase32hex creation happen synchronously first,
then expected validation, payload length and complete payload element validation.
Java creates an owned ASCII String and normalized Long before enqueueing.
No caller ReadableArray or buffer enters the worker. Malformed IDs return
JOURNAL_ID, expected values EXPECTED, null/empty/over-budget payloads
PAYLOAD_LENGTH, and malformed payload elements PAYLOAD_ASCII. Array access/type
exceptions use those fixed codes; owned allocation failure is MEMORY. All these
method-level refusals happen before a native journal operation.

This v2 representation addresses the observed RN String/NUL truncation boundary.
The real RN array conversion carries numbers through JSI dynamic and Java
Double/getDouble, without integer truncation or String NewStringUTF conversion.
Java checks type and numeric value before casting. Raw non-array arguments and
VM failures can be refused by RN before the Java method; array materialization
also occurs there. Java cannot guarantee fixed packets or a whole-stack resource
cap before entry. The shared JS adapter must first validate, copy and bound its
arrays. See the [bytes candidate](../../../docs/protocol-freeze/android-rn-journal-bytes-candidate.md)
for the exact interface and remaining representation/runtime limits.

A single lazy worker constructs and uses the unchanged `NativeTaskJournal`.
At most16 outstanding operations includes both running and queued; excess gets
QUEUE_FULL. Native host Context/noBackup/canonical-path/UID/0700/parent-sync/CAS
policy is reused without changes. Complete old success and fixed failure resolve
exactly five fields: `present/revision/payload/durable/errorCode`. Errors have zero
record fields, and load always has durable=false. Successful CAS must match the
old host's full payload/revision/ACK after all native closes, not a script bool.

Invalidate/destroy is terminal. It rejects new work and settles unexecuted work
as INVALIDATED; it does not interrupt native IO or reopen a host. Cancellation
after entry into a possible CAS returns WRITE_UNKNOWN and stops this bridge.
WritableMap allocation/validation or Promise-delivery failure after a possible
CAS has the same unknown outcome; no late native return emits a replacement ACK,
and no automatic retry is made. Old IO/MEMORY/INTERNAL/WRITE_UNKNOWN/STOPPED CAS
responses also stop the bridge. A fresh module/host must load the actual record
before higher layers decide recovery; lifecycle termination never restarts it.
Creating another JS journal/factory while the same native module is STOPPED does
not reopen its host or restore query access. There is no same-module reset or
reopen method; a new module/runtime or app restart is required before load. This
batch does not establish same-module recovery after an unknown write.

Each supplied Promise gets one logical settlement attempt. If packet allocation
or resolution fails, fallback reject contains only the fixed code/message, no
exception cause/path/payload. A destroyed runtime or fatal VM/OOM can prevent
actual callback delivery; this is not proof of no write or of JS consumption.
The short settlement lock orders delivery attempts with lifecycle termination;
native IO itself never holds it. The bridge stores no approval token and confers
no signing, transaction submission, finality or funds authority.

New Gradle library references the frozen native host Java sources/CMake instead
of copying them. It uses the existing root SDK/NDK and react-android dependency,
API24/CMake3.22.1, and only x86_64/arm64-v8a. The prior JNI16KB target remains
unchanged; building these declarations does not prove other ABIs or platforms.

The source author does not build, run Gradle/tests, install, use ADB or modify
products, TS, the old host/JNI/C or dependency locks. Root owns actual
protocol2 build/integration checks; earlier protocol1 results do not verify v2.
The shared strict DeliveryRecord adapter is a separate required layer; this
opaque bridge does not validate task/step identity or financial JSON itself.
Product UID integration, native financial validation, lifecycle fault injection,
device matrix, secrets/custody/signing, real chain receipts/funds, complete freeze
and professional approval remain unaccepted. Windows delivery stays cancelled.
