# Public local vault envelope codec

This isolated C99 candidate reads and writes the fixed SFVAULT1 local ciphertext
container. The complete header is exactly 165-byte AAD, followed by 17..4112
opaque ciphertext/tag bytes. Complete blobs are 182..4277 bytes. Integers are
little endian; unknown version/suite, zero wallet/profile identifiers, hardened
account index, wrong public prefix, lengths, budgets and trailing bytes refuse
in the contract's fixed order.

There is no allocator, mutex, IO, RNG, hashing, encryption, provider dependency,
Keystore, secret recovery or permission API in `vault.c`. Metadata is public and
unauthenticated. The codec does not check the point on a curve or its address,
choose a production recovery profile, prove nonce randomness or authenticate a
tag. In particular, zero nonce is permitted and synthetic ciphertext is merely
opaque test data.

`vault_blob` and `vault_record` are complete fixed values, including all carrier
bytes and a copied meaning string. Normal failures clear the entire supplied
output, including flags, padding and length. Successful decode sets only
`format_parsed=true`, `meaning="unverified_ciphertext"`; authenticated,
secrets_available and funds_authorized remain false. The input and each output
can be independently copied and changed after a call. Ordinary C caller memory
must be valid, input/output disjoint and inputs stable during the call; forged
pointers and native memory races are not addressed by this syntax codec.

Limits may only tighten positive hard caps 4277/4112. Decode checks NULL,
configuration/input budget, complete header, each ordered metadata field,
declared ciphertext width/budget and exact whole length before copying values.
Encode checks NULL/config, metadata, ciphertext length and budget, then output
budget (`LIMIT_OUTPUT`) before publishing the complete bytes.

Root's generated `vault_vectors.h` supplies independent complete public blob,
AAD, metadata and fixed-error facts. The new consumer checks both codec paths,
every expected carrier/field, copies, all-zero failures and the non-authority
flags. Root performs the formal Android API24 x86_64 and arm64-v8a builds;
arm64 build does not imply arm64 runtime success. CMake has no external provider
or download and uses existing NDK `ANDROID_NATIVE_API_LEVEL`/`ANDROID_ABI`,
`VAULT_VECTORS_INCLUDE_DIR`, 16KB max-page-size and `vault_envelope_test`.

The user has selected recovery direction A, the common Ethereum BIP39/BIP32 path.
This codec does not select or implement a production recovery profile. It is not
AEAD/secure-custody acceptance, native creation/import, device authentication,
wallet signing, durable file publication, trusted chain state or a real receipt.
