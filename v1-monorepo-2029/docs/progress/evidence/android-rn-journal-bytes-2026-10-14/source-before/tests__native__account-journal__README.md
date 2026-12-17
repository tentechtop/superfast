# Linux account-journal consumer

This consumer exercises only the new `accountjournal` wrapper. Its fixed public
facts were generated from the written journal byte contract, prior fixed account
givens, and the existing independent Python Plan model. No new Go journal source
or Go output was read before generation. Old wire, cryptography, Plan, ledger and
durablelog suites are not rerun or counted here.

The independent generation on 2026-10-14 executed once and saved both process
streams, observed exit code, actual timestamps, executable/source/corpus hashes,
and exclusive source/corpus snapshots under
`docs/progress/evidence/account-journal-2026-10-14/reference-*`. The saved facts
contain two three-operation histories, two alternatives using the same nonce,
21 complete bootstrap bindings, and 14 journal replay refusals. Reordering a
complete bootstrap is equivalent; changes to namespace, scope, every parameter,
fees or retained account fields are bound separately.

The external Linux tests use actual files on a private Linux filesystem. They
check complete file bytes and complete account/fee/sequence state, submission
versus replay views, duplicate raw without another debit or append, copied input
and output ownership, close/reopen permanent sequences, invalid input before
writing, resource refusal with a usable instance, competing same-nonce inputs,
copied wrappers sharing close/poison, corrupted files without repair, and a real
permission guard failure. A separate child acknowledges returned synchronous
submissions before the parent sends SIGKILL; the parent checks the signal status,
then opens the same file and compares the exact bytes and state.

From the node module, the root integration owner cross-compiles only this new
package and runs the test executable under Linux. It supplies an absolute Linux
fixture path through `SUPERFAST_ACCOUNT_JOURNAL_VECTORS`, and sets `TMPDIR` to a
private directory on the Linux root filesystem. The test rejects a 9p/DrvFS
journal directory; repository sources and fixture files may remain on `/mnt/f`.

```text
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go test -c -o <test-elf> ./internal/protocol/accountjournal
SUPERFAST_ACCOUNT_JOURNAL_VECTORS=/mnt/f/workSpace2029/superfast/tests/vectors/transactions/account-journal-v0.1.json TMPDIR=<private-linux-tmp> <test-elf> -test.v -test.timeout=60s
```

The root records the actual toolchain, command, ELF, Linux kernel/filesystem,
source and corpus bindings. The child inherits the fixture environment and is
launched from the same test ELF; there is no device operation or Windows product
build. Source preparation is not an execution result.

SIGKILL recovery does not demonstrate physical power-loss durability. Full I/O
fault cuts, race instrumentation, hostile same-UID changes, external monotonic
freshness, anti-rollback, cross-device fencing, Android/iOS, authenticated account
history, signatures, consensus, real funds and professional approval remain
`not_run`. The separate same-package poison-boundary test is an injected negative
error-path check; its fake Append is not represented as actual storage success.
All views remain unverified development data with signature/finality/funds flags
false, and the production node does not expose this candidate as a funds API.
