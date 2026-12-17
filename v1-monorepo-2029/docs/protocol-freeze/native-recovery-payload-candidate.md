# Native recovery material payload

Version 0.1.0, draft, M0.04/F8. Implements an internal native codec, with no JS,
Agent, HTTP, RNG, UI, storage or permission entry point. It stores BIP39 entropy
and the exact original UTF-8 additional passphrase so later native recovery can
reconstruct the English mnemonic and apply pure NFKD/PBKDF2/BIP32 using ADR0006.
It does not implement those derivation operations or prove a native crypto provider.

The profile descriptor is the exact LF bytes of
`native/wallet-custody/payload/profile-v1.txt`, including its final LF and no NUL.
Its SHA256 is `40c160aa12946d15aabc2fb8c0eb11f049c494fda3f9317b875573f8e2c6e68e`.
This candidate fixes the selected common Ethereum address path and local material
representation. It does not choose a production transaction signature suite or
freeze the complete wallet protocol. Unknown digests are rejected; no migration
or index skipping occurs. This local payload is not P2P or transaction wire data.

| Offset | Field | Encoding |
| --- | --- | --- |
| 0 | magic | 8 bytes `SFRECOV1` |
| 8 | payload version | u16 little endian, exactly 1 |
| 10 | profile digest | 32 bytes, exact descriptor digest |
| 42 | account index | u32 little endian, less than 2^31 |
| 46 | entropy length | u8, exactly 16/20/24/28/32 |
| 47 | BIP39 entropy | exactly entropy length bytes |
| 47+entropy length | original passphrase length | u16 little endian, 0..1024 |
| 49+entropy length | original passphrase | strict scalar UTF-8, no NUL, exact bytes |

Total length is 65..1105 bytes, with no tail accepted. The current source-bound
profile retains the existing recovery input budget. This is a native secret
format constraint, unaffected by the user's separate AI-response size decision.
All entropy bit patterns are permitted, including zero; no random-generation
claim follows. Passphrase bytes are never trimmed or normalized by this codec.
Composed/decomposed text, non-BMP text and more than 30 combining marks are
preserved. A future derivation provider must independently check pure NFKD and
its normalized budget before accepting creation or use.

Both encode/decode require the exact profile and account index to match the
provided container metadata. Metadata is still untrusted. The caller must verify
the real AEAD tag and recover/compare the complete derived public key/address
before using material. Codec success provides no authentication, freshness,
backup confirmation or funds permission. Matching only profile/index cannot
establish identity. No real secrets are accepted by the public test consumer.

Outputs are fixed owned buffers, wholly zeroed on errors; `vr_clear` uses volatile
stores for caller-controlled cleanup. Caller supplies stable, disjoint live
buffers and owns their lifetime. Invalid C pointers/data races and library/OS
copies are outside this guarantee; no absolute erasure or constant-time private
key computation is claimed. Native protected UI, the constant-time recovery
provider, AEAD integration, trusted noBackup/JNI persistence host, Android APP UID,
iOS, device authentication and professional review remain unfinished.

Independent Python struct facts and the new C consumer cover exact complete
bytes, all entropy sizes, profile/index binding, every truncation, tails, malformed
UTF-8, ownership/clear outputs and hard limits. The prior SFVAULT1 codec, AEAD,
signature provider and store suites are unchanged and not rerun.
