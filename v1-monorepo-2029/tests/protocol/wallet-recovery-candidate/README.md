# Isolated wallet recovery candidate

This independent Go module implements the fixed profile in
`docs/protocol-freeze/wallet-recovery-profile-candidate.md`. It is not imported by
the node or either product application. Do not supply real wallet secrets.

`DerivePublic(mnemonic, passphrase []byte, index uint32, limits Limits)` returns
only a value `PublicIdentity`: candidate profile, numeric version 1, exact
`m/44'/60'/0'/0/index` path, uncompressed 65-byte secp256k1 public key and the last
20 bytes of legacy Keccak-256 of its X/Y coordinates. Failure returns the whole
zero identity and a fixed `*Error`. Inputs are not modified; callers must not
mutate them concurrently. Empty passphrase is valid. Every valid passphrase can
produce a different address; the algorithm cannot recognize an unintended one.

English BIP39 inputs accept 12/15/18/21/24 words with the correct checksum. UTF-8
and NUL checks precede Unicode 15.0.0 NFKD; raw and normalized inputs have separately checked,
tightenable 1024-byte budgets. Mnemonic formatting is exact after NFKD: lowercase
ASCII words separated by one ASCII space, with no trimming, merging or repair.
Passphrase whitespace and case are preserved after NFKD. The embedded public
2048-word list and its attribution are `english.txt` and `NOTICE.txt`.

The seed uses PBKDF2-HMAC-SHA512 with 2048 iterations and 64-byte output. BIP32
uses `Bitcoin seed`, secp256k1 and the exact requested child index. Invalid master
or child keys are rejected; the code never advances an index silently. Child
IL=0 is allowed. The HMAC injection seam exists only as an unexported per-call
test function, not a replaceable global provider or package API.

Controlled mnemonic/passphrase copies, entropy/checksum work, salt, seed, HMAC
outputs, key bytes, chain codes and scalar objects are cleared where practical.
Go runtime, normalization and crypto-provider internal copies/GC cannot be
proved erased. This is not a secure device secret host. There is no secret
return, random generation, signing, storage or network interface.

Tests consume the root-downloaded 24 official public BIP39 facts and a separate
Python-generated public identity/rejection file under `tests/vectors/wallet`.
They check independent expected values, all five word counts, NFKD, exact paths,
strict error priority, whole-zero failures, copy isolation and private invalid
master/child seams. Only root runs the formal Linux suite and vet; source writing
or formatting does not establish test success. This module does not complete
Android/iOS recovery, secure storage, per-transaction authorization, production
profile freezing or real transfers/receipts.
