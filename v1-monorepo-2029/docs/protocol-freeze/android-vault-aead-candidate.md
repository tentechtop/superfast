# Android vault AEAD completion candidate

Version 0.1.0, draft, M0.04/F8. This batch implements the missing one-use
completion of the existing `AndroidVaultKeys.PreparedOperation`. It is an
internal native precursor to creation/import. It does not grant transaction
permission, expose secrets to JS, publish a wallet file, or open a production
wallet flow before the full protocol and custody prerequisites are met.

`AndroidVaultAead` binds one prepared system Cipher to owned input bytes, exactly
165 bytes of AAD, the provider nonce and the declared ciphertext length of the
existing SFVAULT1 format. The existing container codec remains responsible for
full structural/metadata validation; these binding checks are not a second
container parser. Input plaintext is bounded to 1..4096 bytes and ciphertext to
17..4112. No arbitrary-sized payload, caller-selected alias/path, deterministic
nonce, external Cipher or exportable wrapping key is accepted by this adapter.

Only the same `BiometricPrompt.AuthenticationResult` Cipher can complete the
operation, and actual `updateAAD/doFinal` success is required. Authentication is
per operation under the existing KeyInfo policy. There is no boolean unlock or
cached authorization. A callback alone does not prove that a key operation can
succeed. This adapter does not itself show the prompt or implement content
review; a future protected native screen must own both lifecycle invalidation
and the exact prompt CryptoObject. Authenticated recovery is not funds approval.

Binding consumes the preparation, including on malformed input. Completion is
one attempt: success, wrong Cipher/result, expiry, clock regression, tag/provider
failure and explicit cancellation cannot be retried on the same operation.
The deadline uses native `SystemClock.elapsedRealtime`, maximum TTL 120 seconds,
and is checked before and after cryptographic work. Cancellation is synchronized
with completion; a successful return wins if it finished before cancellation.
The future UI must serialize result delivery with its own lifecycle epoch so a
returned native result is not used after its screen becomes invalid. No claim of
complete background/lock-screen handling is made by this primitive.

Owned AAD/input are cleared at every terminal transition; a decrypted result is
returned once to the native caller, who must validate recovery identity and wipe
it after use. A successful tag does not establish freshness, profile validity,
chain state, backup completion or authorization. Managed/provider copies cannot
be guaranteed erased. No data or platform exception messages are logged.

Validation: new JDK and physical Android consumers use public synthetic data for
roundtrip, full AAD/tag mutation, replacement Cipher, cancellation, retry, input
ownership, budgets, deadline and clock regression. Software Cipher checks are
separate from AndroidKeyStore authentication. A signed instrumentation targets
the wallet's real UID to read current device capability; install refusal is a
failure and cannot be replaced by shell or old emulator evidence. No tests read
existing wallet/API files or change PIN, enrollment, authentication policy or
settings. Real authentication, protected import/backup UI, recovery-secret
provider, durable ciphertext, key invalidation/cross-UID/reinstall, iOS and
independent/professional review remain separate requirements.

Platform contract: [CryptoObject](https://developer.android.com/reference/android/hardware/biometrics/BiometricPrompt.CryptoObject)
distinguishes per-use cryptographic authentication from timed key unlocking.
