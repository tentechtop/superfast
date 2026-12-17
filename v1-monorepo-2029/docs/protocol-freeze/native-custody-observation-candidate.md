# Public creation responsibility and observation

2026-10-16, M0.04/F8 draft. Independent native module only. It is **not connected** to any006 creation/import/publish entry or product bridge, and does not repair product restart fencing. Existing host/recovery/UI and their review scope remain unchanged. No signing, secrets, authentication or chain authority is introduced.

## Fixed public record

Existing trusted Context/noBackup/UID semantics are used. The existing-only observer resolver never calls the write-side nd_open or framework getNoBackupFilesDir, which could create directories. Child names are fixed: `superfast-wallet-creation-v1` for the single responsibility slot and existing `superfast-wallet-vault-v1` for ciphertext. No caller/JS path, journal filename or arbitrary selector enters the Java interface.

The public responsibility is a177-byte record inside the unchanged task_journal CAS/CRC framing. Fixed journal ID is ASCII `SFCREATEOBS00001`. No JSON/AtomicFile surrogate is used.

| Offset | Bytes | Field |
| --- | --- | --- |
| 0 | 8 | SFCRSP01 |
| 8 | 2 | version1 little endian |
| 10 | 1 | purpose1=create or2=import |
| 11 | 1 | stage1=KEY_INTENT,2=PUBLISH_INTENT,3=REPORTED |
| 12 | 1 | reported publisher outcome0=NONE,1=DURABLE,2=CONFLICT,3=WRITE_UNKNOWN,4=DURABLE_REVOKED; zero before stage3 |
| 13 | 3 | zero reserved |
| 16 | 16 | internally generated nonzero public operation ID; kernel CSPRNG, no weak fallback |
| 32 | 8 | original internal source epoch,1..INT64_MAX; no reusable capability |
| 40 | 16 | wallet ID |
| 56 | 32 | existing fixed profile digest |
| 88 | 4 | exact nonhardened index |
| 92 | 65 | public key |
| 157 | 20 | address |

The outer revision must be stage-1:0/1/2. Unsupported version/length/reserved/purpose/stage/profile/structure or mismatched revision fails. Public metadata is supplied by the future trusted native owner; structural binding does not independently prove it was derived or authenticated. Callers supply stable live native data/FDs and callback contexts, never a model/JS auth assertion. No entropy, mnemonic, passphrase, seed, scalar, API key, CryptoObject or confirmation capability is stored.

## Write-ahead boundary and one-time native ownership

co_begin refuses existing slots, including empty/incomplete directories left by interruption, and unattributed key/file inventory. It never adopts or removes them. Only the initial caller's full task_journal synchronous ACK returns a live process-bound native ticket. co_enter_key consumes one local key-entry reservation after that ACK. It neither creates a key nor authenticates anything.

Before ciphertext publication, the same ticket requires expected revision0, its prior key-entry reservation and trusted public key-presence inventory, then CAS-publishes PUBLISH_INTENT. Only this call's full ACK permits one co_enter_publish reservation. Observing a complete record on reopen never recreates either reservation. A newly opened owner/process gets observation facts, not a resume ticket. Inherited fork tickets are refused by PID binding. These local reservations are separate from real per-use system authentication, backup confirmation and funds authorization.

CAS conflict, guard/pending corruption or unknown mutation stops further ticket use. co_cancel is an atomic revoke and does not wait for IO. Mutation lock acquisition uses try-lock and never waits; the acquired mutation mutex serializes record IO. Cancellation uses a separate atomic flag and does not wait for that IO. Underlying task_journal's independent process locks/CAS determine file publication. Destroy requires all workers to have returned. No clone or cold adoption API exists. Already-started record IO may finish after cancellation and returns ACK_REVOKED with the observed ACK, never a fresh entry reservation.

Once an owned publication reservation existed, co_report can retain its one late public outcome even after cancellation. A reported DURABLE becomes DURABLE_REVOKED if the ticket was already revoked. This is a producer-reported disk fact, not verified AEAD/human completion. A failure writing the report leaves an explicit unknown result and no retry/permission. A crash can leave PUBLISH_INTENT even if ciphertext had reached its ACK; observation must retain that uncertainty.

This first slot is never automatically resolved, cleared, reused, migrated or reset. It intentionally blocks subsequent claims. Future user-driven reconciliation/multiple-wallet lifecycle is unfinished. No physical transaction spans Keystore, this record and the ciphertext store. Persistent records assume a coherent local filesystem and cooperating writers; deletion, restored backups, malicious same-UID/root changes and rollback are not freshness proofs.

## Observation semantics

co_observe opens existing children only. Missing record/guard, pending files and unexpected entries fail closed. It uses unchanged tj_load/vs_load, which synchronize an **existing responsibility guard** and may synchronize ciphertext guards; observation is payload-read-only, **not zero-write syscalls**. Preflight requires guards, so missing guards are not intentionally recreated. Cooperating writers never delete them; no sandbox against hostile concurrent removal is claimed. Observation never calls CAS, pending cleanup, key creation/deletion, ciphertext publication or directory repair.

The observer reads the current known responsibility, system alias existence and ciphertext existence/outer framing/public identity match. These are sequential public observations, not one atomic snapshot across Keystore/files. Existing matching key aliases are not secret access. Without a valid responsibility, all wallet-prefix keys/files are unattributed; no orphan is claimed for this operation. Errors remain unknown/incomplete/corrupt facts with needsObservation; this invocation not writing is not proof of no prior record.

Ciphertext MATCH_UNAUTHENTICATED means only original store framing/CRC/format and exact public identity matched. A key existing, CRC, parsed metadata or recorded publisher ACK does not prove AEAD, secrets, backup, ownership, freshness, human completion or account activation. The C view and Java snapshot keep authenticated/backupConfirmed/creationComplete/fresh/fundsAuthorized=false. All existing responsibilities/orphans require observation. Actual authenticated recovery must use the existing real prompt/AEAD/full derived-identity path; it is not invoked here.

The private Java adapter returns only a232-byte public snapshot and queries existing AndroidVaultKeys.exists plus aliases. JNI does not expose begin/enter/report or tickets. No Android/product registration is added. The public packet records code/states, disk/alias observations, counts and optional177-byte record; it carries no authentication result or write authority. Large inventories are counted, never silently truncated into success; overflow/resource failures reject.

## Evidence boundary

New23 native groups/279 reported main-process checks, eight actual child SIGKILL/reopen cuts, software key metadata and existing fixed encrypted public fixture. Process deaths are not power loss. New PID ownership/CAS/unknown-intent concerns justified the final affected rerun; the initial20/241 pass and its exact source/binaries remain archived. Normal libraries exclude test hooks/software GCM. Both ABI/JNI and Java compile. No old006/005/recovery/Unicode suites or six passed Linux race consumers are rerun. Remote CI, actual Android/AppUID/Keystore/AEAD/prompt, current independent/professional/side-channel and physical faults remain not_run.

Unchanged006 read-only review left Q2 input-feedback issue and Q1/Q3 ordering questions open; F001 is not closed. Its independent execution validation was platform-blocked according to the manager and is not retried here. Neither public observation nor compilation replaces that validation.
