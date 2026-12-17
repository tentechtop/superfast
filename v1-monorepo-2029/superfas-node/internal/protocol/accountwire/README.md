# Draft unsigned native account declaration

`accountwire` is an isolated F2/F3/F8 draft codec, version `0.1.0`. Its exact
contract is [account-wire-candidate.md](../../../../docs/protocol-freeze/account-wire-candidate.md).
It supplies `EncodeIntent`, `DecodeIntent`, `DefaultLimits` and an
`UnverifiedIntent` value carrier. It supplies no signing bytes, hash, transaction
ID, signature recovery, funds authorization, ledger, RPC or P2P entry point.

The `SFTXPRE1` domain, u16 version `1`, purpose `1`, native-account entry `1` and
two-variant Borsh enum form a 13-byte header. Common fields bind all three network
components, rules digest, 20-byte sender, declared generation/nonce/height range,
LE256 maximum total fee, u64 resource budget and LE256 maximum unit fee. A 20-byte
recipient follows them. Native transfer (`Kind=0`) adds one LE256 native amount
and is exactly 317 bytes; close (`Kind=1`) is exactly 285 bytes and has no amount
field. For close, the unused host `AmountLE` must be zero. No memo, signature,
arbitrary asset, opaque payload or extra invocation is implied.

These u64/LE256 representations are tool carriers, not a final ledger width,
asset precision, fee schedule, nonce relationship with EVM or Ethereum envelope.
The asset is implicitly the chain's unique native asset. All-zero accounts and
fees, zero transfer amounts, maximum integers, self recipients and reversed
declared height ranges are syntax values; decoding does not accept an operation.
Close recipient ownership, ordinary-account minimum balance, recoverable atomic
close, replay protection, fee settlement and native wallet consent remain
separate unresolved full-freeze work.

Both `Limits` byte budgets must be positive and at most 317. Encode applies only
the output budget and Decode only the input budget after complete configuration
validation. Budgets may be tightened and are not production-chain parameters.

Refusal order is fixed:

- Encode: `LIMIT_CONFIG` → `VERSION` → `KIND` → `LIMIT_OUTPUT` →
  `UNUSED_AMOUNT`.
- Decode: `LIMIT_CONFIG` → `LIMIT_INPUT` → `TRUNCATED` for a header shorter
  than 13 bytes → `DOMAIN` → `VERSION` → `PURPOSE` → `ENTRY` → `KIND` →
  `TRUNCATED` for an incomplete known variant → `TRAILING` for extra bytes.

Each scalar and fixed field uses the existing strict Borsh primitive API. No
return value retains an input slice; Encode creates a fresh complete byte slice
and does not mutate the value argument. Any Encode error returns nil bytes; any
Decode error returns the entire zero `UnverifiedIntent`. The stable error code
does not include account contents or transaction bytes. Internal layout or
primitive failures are implementation errors, never a fallback acceptance.

No complete F2/F3/F6/F8 freeze, consensus/funds/key professional review, actual
account model, persistent funds state, safe device signing or native wallet
transaction validation is claimed. The package does not make the readonly node
a chain and does not restore canceled Windows delivery.
