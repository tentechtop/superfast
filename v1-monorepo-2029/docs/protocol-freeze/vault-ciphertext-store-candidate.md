# Ciphertext persistence precursor

Version 0.1.0, draft, M0.04/F8. Reuse the existing SFVAULT1 C codec and native
task-journal atomic publication implementation. Its caller must provide an AEAD
result, never wallet plaintext or a recovery secret. The codec cannot prove that
supplied payload bytes are ciphertext. It stores only bounded, structurally parsed,
**unverified ciphertext**; a successful local durable ACK does not prove an AEAD
tag, profile, recovery identity, freshness, backup, device auth or funds permission.

The internal `vault_store` owns a duplicated directory FD and serializes its calls.
The caller must supply a trusted, dedicated private vault directory (UID-owned
0700 on supported ext4/f2fs), separate from the task delivery directory, and keep
handle lifetime externally synchronized. The future Android credential noBackup
host must establish that directory and parent durability; no caller path or RN
bridge is implemented here. Existing task-journal policy enforces the actual FD,
files, locking, owned payload, CRC and fsync/rename/fsync publication.

Only initial create and load exist. The expected 16-byte wallet ID must match the
parsed container ID. Create refuses an existing record rather than overwriting,
rotating or deleting a key/container. The stored revision must be zero; subsequent
mutations are unsupported and rejected on load. Load-missing returns an empty
value; load-present never returns a fresh publication ACK. Payload bytes are
copied and re-parsed on every load. Failures clear the entire output.

Any create IO failure is conservatively WRITE_UNKNOWN because the old publication
API cannot identify the exact failing boundary. The entire handle then stops.
A post-rename fsync failure may leave the complete file present; it must not be
reported as absent or retried blindly. Close/reopen and complete load are required
for observation, still without freshness/authentication authority. Corrupt inner
container or outer record stops the handle. Conflict and busy do not overwrite.

New consumers check the wrapper's full-value create/reopen, mismatch/invalid
container before IO, repeated creation, raw-return ownership, inner/outer corruption,
propagated stopped state, competing creators, injected post-rename sync failure
and ACK/SIGKILL/reopen. They do not rerun the old codec/journal suites. Public
synthetic containers are not wallet secrets. Physical Android shell, real App UID,
hardware auth, power loss, hard-link guard, antirollback and professional review
remain distinct evidence. Production creation/import waits for the remaining
native recovery/payload/profile, authenticated wrapping, protected UI and complete
protocol prerequisites.
