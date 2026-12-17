# Certificate byte candidate 0.1.0

This package implements the candidate bytes in `docs/protocol-freeze/complete-certificates.md`. The public entry points are `EncodeQC1`, `EncodeQC2`, `EncodeTC`, `DecodeQC1`, `DecodeQC2`, and `DecodeTC`. They require the complete caller-supplied `quorumbitmap.Snapshot`, its expected `contextwire.Context`, and explicit `Limits`.

All results are `UnverifiedQC1`, `UnverifiedQC2`, or `UnverifiedTC`. The package validates exact canonical bytes, complete-set bitmap width/padding, expected context, and QC2's context/view/block/PrepareID link through `contextid.MatchCommit`. It does not authenticate the supplied snapshot, verify signatures/PoP/points, require a weight threshold, implement DECIDE, or establish finality. A 96-byte signature carrier may contain an invalid point. No verified result or optional verification bypass exists.

The header is the literal `SFCCER01`, u16LE version 1, u8 kind 1/2/3, and u16LE suite 1. If the full supplied set has bitmap width B, exact total sizes are `364+B`, `760+2B`, and `332+B`. QC2 contains one complete inline QC1 with no dynamic-length envelope or recursive certificate. Unknown headers and truncated/trailing bytes are rejected. Failure returns no partial object.

Component caps are 16388 bytes per Borsh bitmap field, including its 4-byte length, and 33528 certificate bytes. Callers may only tighten them. These are resource caps, not protocol limits on validator count; an oversized complete set is rejected without reducing its count or denominator. Fragmentation and production limits remain unimplemented. The package has no production network listener or state side effects and adds no dependency.

Golden tests manually place literal headers, zero preimage fields, the existing `prepare-zero` ID `250751ea681f87abb0207cb150cd8baebb3213ba076ecf3a64de19284bd64595`, predetermined bitmaps, and opaque repeated signature bytes. For N=9, B=2: QC1's bitmap/signature begin at 264/270, QC2's bitmap/signature/inline QC1 at 296/302/398, and TC's bitmap/signature at 232/238. No serializer under test constructs these expected bytes. Other cases check all short prefixes, unknown headers, forged bitmap lengths, padding, budgets, changed inline/link fields, copy ownership, and concurrent read-only calls. Concurrent input mutation is unsupported; read-only concurrency testing is not a race-detector result.

Actual execution and independent/professional review outcomes are recorded by the parent work batch; this README does not claim them.
