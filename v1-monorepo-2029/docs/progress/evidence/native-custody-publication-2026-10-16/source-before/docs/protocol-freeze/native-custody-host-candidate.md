# Native custody lifecycle and ciphertext host precursor

2026-10-16, draft, M0.04/F8. Internal candidate only. No product/RN registration,
wallet create/import UI, transaction signing or funds capability is enabled.

## One operation owns secrets

The C host allocates monotonically increasing native IDs, never raw pointers or
reused IDs. At most eight pending operations bound local resources. A fresh ID
holds no secrets and gets a fixed 120-second deadline from the same
`nr_monotonic_ms` clock used by recovery. A worker consumes it on success or
failure. Duplicate work is BUSY while running and HANDLE after consumption.
Cancel destroys an idle ID or atomically revokes a running worker; only that
worker releases its buffers. Cancellation and final publication share a mutex.

Entropy, wallet ID and each fresh blinding seed come from the kernel
`getrandom` syscall with GRND_NONBLOCK. EINTR and short reads are handled with
deadline/cancellation checks; zero, unavailable entropy, ENOSYS and other errors
fail closed and wipe partial output. No seed, claimed randomness, file path,
fallback PRNG or caller random provider exists in the normal API. Test fault
injection uses linker wrapping only. The test-only shorter-deadline function
does not occur in normal libraries.

`nh_generate_cipher` is an internal first creation precursor: 256-bit entropy,
index zero and no optional passphrase, recovery through the existing module,
then an owned plaintext payload passed to a synchronous trusted AEAD adapter.
Only the adapter's encrypted container and public identity can leave the call,
after metadata checks. It performs no file write or system-key creation and has
no Java/JNI/RN creation entry. The sample known-key software AES adapter exists
only in public tests. It cannot be used as production custody.

## Authenticated open and identity

`nh_verify_cipher` copies the entire bounded container and expected wallet ID,
parses syntax, invokes a fixed trusted AEAD adapter, then decodes the existing
SFRECOV1 profile and re-derives identity with a fresh native blind. Profile,
exact account index, full 65-byte public key and 20-byte address must all match
the metadata authenticated by AEAD. Tag, profile, metadata or identity mismatch,
cancel or expiry returns no identity. All fixed failure outputs and owned
plaintext, recovery temporaries and blinding are cleared. Plaintext structure
matching alone is never treated as AEAD proof.

C provider callbacks are an internal trust boundary, not a security sandbox
against arbitrary native code in the process. There is no authentication boolean
or caller plaintext JNI method. The Android adapter calls the existing
AndroidVaultAead with the real AuthenticationResult and exact CryptoObject;
VaultAeadOperation.completeBound consumes once and compares the exact native
AAD/ciphertext snapshot before doFinal. The JNI worker copies the returned
private Java plaintext into native owned storage, wipes that Java array, then
does native payload decode and derivation. Only packed public identity is
returned. No mnemonic, entropy, seed or scalar is returned to JS, logs or models.

## Trusted Android files and lifecycle

NativeVaultHost is package-private and uses only the trusted credential-protected
application Context with the calling UID. Canonical framework noBackup must be
the fixed no_backup child of canonical framework dataDir. JNI walks the path
with NOFOLLOW, pins and checks app-data/noBackup UID/GID/type and permission,
then opens only superfast-wallet-vault-v1 at exact 0700. New-directory parent
entries are synced; an existing wrong mode or owner is rejected, not repaired.
The unchanged vault_store/task_journal performs the actual ciphertext load.
Files, links and supported filesystems retain that module's policy.

The adapter opens an existing system wrapping key; it does not generate one or
lower lock/authentication policy. An OpenAttempt owns ciphertext, one AEAD
preparation and a private native ID. complete runs on a worker, accepts the
actual native prompt result and publishes public identity once. cancel/close
revokes native work before optional cleanup and never frees an executing
worker's buffers. Its future native UI must close on background, focus loss,
destruction and expiry; that UI/lifecycle wiring is not implemented here.

## Exact scope of evidence

New public C composition tests cover actual software AEAD, authenticated identity
mismatch, entropy faults/short reads, concurrent duplicate/cancel, expiry and
fixed-directory/store boundaries. New JDK tests cover completeBound. Existing
recovery/AEAD/store suites are not rerun. Both NDK API24 ABI libraries compile;
Java adapters compile against Android API36 and retain the API30+ key gate.
The static public executable runs on WSL Linux, not Android/App UID. No new APK
or unnecessary diagnostic application is created.

Managed/provider internal copies, stack remanence, abrupt process death,
same-UID malicious filesystem/code, physical storage failures, rollback/clones,
all IO fault boundaries and native side channels are not solved by this stage.
Unicode/word-table recovery is not claimed constant time. Callback/KDF calls
are not forcibly interrupted; their owner rejects and wipes once they return.
Real Keystore/AppUID authentication, protected creation/import, native backup,
per-transaction signing, independent/professional review, full protocol freeze
and real funds remain unfinished.

Primary contracts: [getrandom](https://man7.org/linux/man-pages/man2/getrandom.2.html),
[Android Context](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir()),
[real authentication result](https://developer.android.com/reference/android/hardware/biometrics/BiometricPrompt.AuthenticationResult#getCryptoObject()).
