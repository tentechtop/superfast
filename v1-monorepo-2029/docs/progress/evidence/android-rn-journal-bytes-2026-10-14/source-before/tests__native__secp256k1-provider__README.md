# Isolated native signature provider candidate

These five sources consume the explicitly acquired Bitcoin Core libsecp256k1
v0.8.0 commit `6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d` (MIT). Acquisition and
source/license bindings are owned by root. The CMake project neither downloads
dependencies nor enters either product's build. Only Android API 24 x86_64 and
arm64-v8a targets are accepted; provider recovery/static linking is enabled and
all other modules, examples, provider tests and benchmarks are disabled.

The internal `nsp_signer` owns a copied 32-byte scalar and randomized private
provider context. Caller-supplied 32-byte blinding seed is copied and cleared
after context randomization. Fixed public/signature result structs contain only
65 bytes. Exact input widths precede copying, allocations and secret operations;
returned failures provide fixed codes and clear every supplied fixed result.
Signing accepts only a 32-byte digest, with pinned default RFC6979 and no extra
nonce data. High-s is inspected and rejected, never normalized by this adapter;
recovery IDs 2/3 are rejected, never truncated. Public keys are uncompressed.

Provider contexts use the documented preallocated API with privately owned
calloc memory, checked allocation failures and its paired preallocated destroy.
The memory is accessed/cleared only after provider destruction, then freed.
Controlled scalar/context/digest/signature buffers are cleared with volatile
stores. This is best effort, not complete erasure or measured side-channel
protection. Unexpected provider-integrity faults are fatal; the private fatal
callback suppresses provider text and does not recover into corrupted crypto.

This is an ordinary internal native memory API. Callers must supply actual valid
buffers, disjoint input/output storage, a fresh create output slot and live
module-created signer objects. Inputs cannot be changed during a call, and
signer lifecycle must be synchronized. NULL and length errors are checked;
forged addresses, dangling aliases, double-free through another alias and
concurrent destruction are outside the C pointer/lifetime contract. There is no
global authorization-handle registry, magic UAF claim or signing permission.

`nsp_provider_test` reads root's generated `nsp_vectors.h`: nine independent
public scalar/digest/full-public-key/full-signature facts. The executable has no
key command-line or stdin interface. Output contains only case IDs, public keys,
signatures and fixed assertion/count records. It checks copied input, repeated
determinism, distinct blinding seeds, scalar boundaries, lengths and whole-zero
failures. Root performs formal cross-compilation and emulator execution; arm64
build alone cannot establish an arm64 runtime result.

Configure with existing NDK Android toolchain, API 24 and explicit
`SECP256K1_SOURCE_DIR` and `NSP_VECTORS_INCLUDE_DIR`. The five sources do not add
an RN bridge, Keystore, random secret generation, wallet recovery, network,
transaction interpretation or user authorization. Do not load real wallet
secrets. Production profile, secure secret host, native per-transaction approval,
professional review and real chain receipts remain separate unfinished gates.
