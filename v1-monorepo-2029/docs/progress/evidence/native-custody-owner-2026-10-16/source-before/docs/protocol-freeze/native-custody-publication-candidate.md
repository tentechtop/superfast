# Native asynchronous creation draft and ciphertext publication

2026-10-16, draft, M0.04/F8. Internal precursor only. Supported generation remains
256-bit BIP39 entropy, index zero, empty optional passphrase. There is no protected
backup display/confirmation, import UI, product/RN enablement or signing right.

## Owned asynchronous draft

An owner obtains the existing secret-free native ID and registers cancellation
before starting generation. nh_draft_prepare_existing uses the same ID/deadline,
kernel RNG, recovery and payload encoder as synchronous generation. It retains
only owned native payload and public metadata across the real asynchronous
authentication wait. Only public ID/identity/length can leave preparation.
There is no plaintext accessor, secret String, externally supplied entropy,
plaintext/ciphertext publication parameter or backup/authentication boolean.

A process-owned condition thread uses CLOCK_MONOTONIC, the recovery clock, to
destroy idle expired drafts without another API call. Running workers are only
revoked; they clean their buffers after returning. Cancellation, expiration and
final publication are serialized with the original registry mutex; IDs never
repeat. A failed timer setup refuses generation. A timer failure revokes workers,
destroys idle drafts and refuses new drafts. KDF/provider/IO are not forcibly
interrupted, and the owner must still close on native lifecycle events.

The immutable nonce binding consumes once and stores complete native AAD: wallet
ID, fixed profile, exact index, full public key/address, ciphertext length and
provider nonce. Rebind cannot replace it. An unbound publication consumes that
draft as failure. Old synchronous/open handles cannot authorize draft publishing.

## Real provider and fixed publication path

The package-private Android controller retains only the system Cipher/nonce and
public preview while waiting. It accepts the real AuthenticationResult and original
CryptoObject. Only the completion worker privately passes this native payload to
the existing one-attempt AEAD. JNI wipes its private Java plaintext array after
completion. The same native draft verifies exact AAD and ciphertext length before
calling unchanged vs_create in the fixed trusted Context/noBackup root. The API
does not accept arbitrary external ciphertext or a caller destination/path.

The system wrapping-key create/open policy is unchanged. A cancelled/failed
preparation may leave a newly generated system-key alias; this stage does not
delete, reuse/regenerate or hide that orphan possibility. No real key operation
is performed by the current development tests or product UI.

## Publication facts, not wallet completion

The primitive JNI result is allocated/decoded without allocating a result object
after disk IO; Java's public result container is prepared before authentication.
It distinguishes:

| Outcome | Meaning |
| --- | --- |
| NONE | This invocation did not publish a record; it does not prove an earlier callback or existing record was absent. |
| DURABLE | vs_create returned its full synchronous ACK and owner/deadline remained valid at publication. |
| CONFLICT | Existing record was preserved; no overwrite/retry. |
| WRITE_UNKNOWN | Storage/VM failure cannot establish the record outcome; no success or automatic retry. |
| DURABLE_REVOKED | Full ACK was observed but cancellation/expiry/owner or cleanup revoked the operation; no published identity/success. |

Cancellation can race an already started synchronous publication. The record may
be present afterward; unknown or durable-revoked is not collapsed to “nothing was
written.” The ID is consumed in every attempted completion, and the controller
blocks further creation after outcomes requiring observation. Reopen/read is an
observation, never automatic overwrite, new entropy retry, backup confirmation or
funds authorization. A late callback for an already erased expired ID returns
HANDLE, not a revived draft. A public identity is returned only for valid DURABLE.

## Validation boundary

Only new asynchronous/publication combinations run: owner cancellation during
generation and provider work, idle expiry without API calls, duplicate callback,
nonce/AAD identity binding, real public-test AEAD, durable create/reopen, conflict,
post-rename sync error and cancel/expiry after actual sync. The error injection
does not claim physical disk EIO or power loss. Existing recovery/AEAD/store and
host-v1 suites are not rerun. Normal libraries exclude test seams/software GCM.

Both Android ABI libraries and Java compile; the public executable runs on WSL
Linux, and the Java outcome/deferred-AEAD consumer runs on JDK. Real Android
Context/JNI/AppUID/Keystore/authentication, protected native owner UI/backup,
import, release/side-channel/professional review, remote CI and real funds remain
unfinished. All earlier full-freeze and per-transaction authorization gates hold.
