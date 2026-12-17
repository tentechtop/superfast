# Android system wrapping-key candidate

The package-private `AndroidVaultKeys` Java adapter uses the calling process UID's AndroidKeyStore. It is an internal engineering candidate for API 30+, independent of React Native and of the AI configuration key store. It does not contain wallet recovery secrets, sign transactions, delete keys, grant funds permission, or publish files. The user selected the BIP39/BIP32 Ethereum recovery direction A; this adapter does not implement recovery. The new companion `AndroidVaultAead` performs authenticated AEAD completion as described below.

`AndroidVaultKeys(Context)` requires a non-null native Context. `aliasForWallet(byte[])` copies exactly 16 nonzero bytes and derives `superfast.wallet.custody.v1.` plus their lowercase 32-character hex encoding. No caller-controlled path or free-form alias is accepted. `deviceSecure()` uses the actual KeyguardManager. `exists(byte[])` only queries the fixed alias and does not require a secure device; the operating system API gate still applies.

`create(byte[])` and `open(byte[])` validate the ID, require API 30+, then check `isDeviceSecure()`. A device without a secure lock fails with `DEVICE_LOCK_REQUIRED` before any key generation or lookup for these methods. Creation refuses an existing alias with `KEY_EXISTS`; opening refuses a missing key with `KEY_MISSING` and never generates a replacement. Creation requests AES-256, encrypt/decrypt, GCM, NoPadding, randomized encryption, required user authentication and duration zero with strong biometric or device credential authentication. A private static lock serializes this adapter's check/create/open/prepare operations. AndroidKeyStore does not provide atomic create-if-absent; other processes, class loaders or code in the same UID must not write this namespace. The lock does not guarantee collision safety against such external writers.

Every open, handle `facts()`, `prepareEncrypt()` and `prepareDecrypt(byte[])` reopens and checks the actual key and KeyInfo. The key must be non-exportable, generated AES-256 with exactly encrypt/decrypt, GCM/NoPadding and the required authentication types. The fixed candidate policy only accepts KeyInfo per-use duration **0 or -1**, with authentication still required and the exact authentication types. It rejects all positive and other negative durations, timed unlock and on-body extension. SDK 36 KeyInfo documentation says -1; its official keystore2 provider initializes and directly returns zero for absent AUTH_TIMEOUT. Root recorded this expression difference and updated the contract before the first compile or runtime. The initial strict -1 source and README have been preserved. Reading source does not demonstrate the device provider's returned value, successful key generation or authentication. A failed post-generation policy check may leave an orphan key. This adapter does not remove it or silently regenerate it.

`KeyHandle` has a private constructor. Preparation exposes one stable `BiometricPrompt.CryptoObject` wrapping the exact initialized Cipher for a future native authentication UI. Encryption gets its 12-byte IV from the provider; decryption only accepts and copies a 12-byte IV. `nonce()` returns a fresh copy. `PreparedOperation` is an unauthenticated preparation. Its new `bind` method consumes it once and fixes AEAD work; content review, native prompt and complete lifecycle ownership remain to be integrated. A callback boolean or an initialized Cipher does not prove authentication or secret recovery.

`KeyFacts` contains only public, immutable value observations. API 30 reports `securityLevelAvailable=false`, raw level `SECURITY_LEVEL_UNKNOWN` (-2), and name `UNKNOWN`, while retaining the separately observed `insideSecureHardware`. API 31+ reports the actual KeyInfo level, including distinct software, trusted environment, StrongBox and unknown/unknown-secure values. Hardware residence and hardware enforcement of authentication are separate fields. No security level, including hardware, independently approves production custody.

Normal failures expose only the fixed `Code` name through `Failure.code()` and its message, with no platform cause, exception text or logging. Fatal Java `Error` is not caught. Native code, reflection and hostile dependencies in the same process are outside this adapter's isolation boundary. All entry points remain package-private; there is no JS, agent, HTTP or product bridge.

2026-10-15: `PreparedOperation.bind(aad, input, ttlMillis)` consumes the preparation
once and creates `AndroidVaultAead`. This native-only adapter owns bounded copies,
binds the exact 165-byte AAD/nonce/ciphertext length, checks the exact authenticated
Cipher, calls real GCM `doFinal` once, and clears input/AAD on success or failure.
`cancel()` invalidates pending work. Native elapsed realtime is checked before and
after completion, with a maximum 120-second deadline and clock regression refusal.
The pure Java `VaultAeadOperation` isolates these ownership/AEAD rules for actual
JDK/Android public tests; callers cannot inject its Cipher or clock through any
product bridge. See `docs/protocol-freeze/android-vault-aead-candidate.md`.

The future protected native UI must cancel on its own lifecycle epoch/expiry and
validate recovery payload and identity before use. The primitive has no timer,
prompt UI, ciphertext publication, backup completion, transaction review, or funds
authority. Buffers remain owned until completion/cancel; no background erasure or
full custody claim follows from the software Cipher tests. Real AndroidKeyStore
authentication and APP UID positive paths remain unverified.

The original 2026-10-13 wrapping-key batch used the bounded shell-UID app_process test with public identities, as preserved in its evidence. The 2026-10-15 AEAD batch is separate. A no-lock rejection is a refusal check and leaves key creation/authentication unverified; it does not constitute custody success. Real APP UID, full authentication, key invalidation, cross-UID, API 24–29, iOS, ciphertext durability/recovery and professional review remain unfinished.
