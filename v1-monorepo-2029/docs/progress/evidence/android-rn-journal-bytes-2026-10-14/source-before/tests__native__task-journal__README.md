# Native task journal public consumer

The root author compiles this C CLI against the internal candidate and generated
`task_journal_vectors.h`, then runs `<actual-CLI> <fresh-owned-0700-root>`.
The root must allocate a new shell-UID namespace on the supported ext2/3/4
filesystem family or F2FS for each run. The shared `0xef53` value does not by
itself distinguish ext4 from ext2/ext3 or prove storage durability.
The consumer author does not compile, run ADB, change APP data or replay older
delivery/crypto/codec suites. A build for arm64 is not an arm64 device run.

`fixtures.cjs --out <new-header>` exclusively serializes the separately saved
Python public facts. It does not recalculate CRC or derive expectations from C.
Generate the header after source freeze; the independent JSON/source/reference
report and actual compiler/ELF/device bindings belong in this batch's evidence.

The CLI consumes 16 full-file facts: four structurally valid records including
one-byte/max140000 payload and the maximum safe revision, and twelve fixed
format/CRC/length refusals. It checks candidate-created complete files against
the independent bytes, success payloads/revisions, and complete zero output on
every normal failed call with an output buffer. It also performs real private
directory/file policy, symlink/hardlink, hard budget, CAS conflict, owned value,
reopen and stale pending checks. All identifiers and payloads are synthetic public
constants; no wallet authorization or financial JSON is reconstructed.

Two forked processes start from the same stored revision. Their actual outcomes
are recorded separately; BUSY is never labeled CONFLICT. Exactly one must obtain
the durable ACK. After both children exit, a stale-revision retry must be CONFLICT,
and the final record must be one complete proposed value. Another child publishes,
writes its actual durable ACK to a pipe, and waits; only after receiving that ACK
does the parent send SIGKILL and reopen/load the complete new value.

The CLI creates only fixed test-owned paths within the supplied directory. It
does not recursively clean the namespace, delete persistent lockfiles, or clean
unknown pending files. Deliberately damaged/link/permission test entries remain
available for the root's evidence. Use a fresh directory for a repair run.

The final marker is `SUPERFAST_NATIVE_TASK_JOURNAL_RESULT:` with format
`superfast.f8.native-task-journal-result.v1`, counts and each actual case outcome.
Exit 1 means an assertion failed. Exit 77 is the supported-filesystem boundary;
it does not count as positive persistence coverage. No paths/payload/platform
exception body are printed. APP UID/noBackup integration, JSON/revision bridge,
every crash cut-point, IO fault injection, real power loss, anti-rollback, financial
proof, mobile matrix and professional approval remain untested.
