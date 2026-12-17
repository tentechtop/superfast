# Android wrapping-key public consumer

This isolated CLI is in package `com.superfast.walletcustody` alongside the
internal `AndroidVaultKeys` candidate. It is not included in either product APP.
The root author owns compilation, D8, device selection and actual execution.
This test author does not run javac, Java, ADB or an older suite.

The required first argument is a fresh, nonzero 32-character lowercase hexadecimal
PUBLIC_TEST wallet ID supplied by the root runner. It selects a fixed candidate
alias in the executing shell UID's AndroidKeyStore. No freely chosen alias,
file path, PIN, API key, wallet recovery material or genuine secret is accepted.
The test never deletes a key or changes the device lock configuration.

For the isolated test only, reflection calls `ActivityThread.systemMain` and
`getSystemContext` to obtain a real framework Context. This bootstrap is not a
production UI, a React Native bridge or a future authentication implementation.
The test prepares its own shell thread/main Looper when absent, without starting
a loop or UI. It records actual before/after Looper and initialization stages.
Before the first KeyStore query it records `Security.getProvider("AndroidKeyStore")`;
when missing, it invokes the official SDK36 framework
`android.security.keystore2.AndroidKeyStoreProvider.install()` through test-only
reflection and records the actual provider before/after classes. It never installs
a replacement provider or changes an authentication policy. This shell bootstrap
is not evidence about normal APP initialization or the original r3 abort cause.

The result records actual API/PID/UID and `KeyguardManager.isDeviceSecure`, then
executes fixed input guards and checks alias existence before/after creation.

On a device without a secure lock, creation must return `DEVICE_LOCK_REQUIRED`
and leave the alias absent; opening must refuse. Creation, KeyInfo,
authentication and AEAD positive paths are marked `not_run`. On a device with
a secure lock, the CLI records actual create/open/collision results and specific
public KeyInfo fields. It never starts an authentication prompt. If an operation
is prepared, an unauthenticated operation uses that same Cipher and only public
test bytes; its observed result does not stand for user authorization.

The root invokes the compiled CLI using its actual DEX location:

```text
CLASSPATH=<actual-DEX> app_process / com.superfast.walletcustody.AndroidVaultKeyPublicTest <public-wallet-id-hex>
```

The only optional second argument is `--security-continuation`. It reuses the 21
input guards actually passed in `actual-r3-device-run.stdout.raw` and reports them
as skipped, without claiming they executed again. It still bootstraps a fresh
Context, reads real Keyguard state and runs all previously unpassed alias/create/
open checks. The default full invocation continues to run all input guards.
Public-test failures record at most four exception classes and eight stack
class/method pairs per exception; exception messages and input materials are absent.

The final JSON marker is `SUPERFAST_ANDROID_VAULT_KEY_RESULT:` with format
`superfast.f8.android-vault-key-public-result.v1`. Fixed codes replace platform
exception text. Public policy observations are kept separate from assertions.
Production acceptance, secrets availability, funds authorization and professional
approval stay false. APP UID, authentication success, keystore invalidation,
cross-UID protection, AEAD payload publication and other platform paths are
outside this bounded consumer.

## New one-attempt AEAD checks (2026-10-15)

`VaultAeadPublicTest` exercises the new production `VaultAeadOperation` with public
synthetic AES256/GCM data. Node/OpenSSL independently generates three complete
reference outputs. Fourteen behavioral groups cover full AAD and ciphertext/tag
mutations, owned input copies and actual clearing, exact Cipher replacement,
repeat completion, explicit cancellation, budgets, pre/post-work expiry and
clock regression, clock failure, and two competing completion threads.
These software Cipher results do not demonstrate AndroidKeyStore or user auth.

Use an existing JDK21 (`JAVA_HOME`) and a fresh output directory:

```text
node tests/native/android-vault-key/run-aead.mjs --out .build/vault-aead-new-run
```

Add `--android-sdk <existing SDK36> --device <explicit online serial>` to compile
the internal Android adapters and the same public consumer to DEX, compare pushed
DEX bytes, read current Keyguard capability and execute on that device's **shell
UID**. It does not install an APK, generate keys, authenticate or read product
data. The output records each real command and failure. No old suite is rerun.
For a capability-only continuation, add `--mode capability`; it compiles the
current adapters but explicitly skips the already-passed JDK/Android AEAD groups.

`WalletCustodyInstrumentation` is a separate signed test-only APK entry for
reading capability in the wallet target's real UID. It has no storage/network
access in its code and does not generate keys. The physical phone rejected its
first installation with `INSTALL_FAILED_USER_RESTRICTED`; APP UID validation
therefore remains not_run. Do not retry that installation without resolving the
device refusal with the user, or relabel shell observations as APP UID evidence.
