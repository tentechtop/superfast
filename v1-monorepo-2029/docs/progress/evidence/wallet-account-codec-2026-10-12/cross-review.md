# Wallet account codec cross-author review

Recorded 2026-10-12T10:46:53.320Z; reviewer /root/wallet_account_codec_owner; status passed.

Static cross-author review of root tests, independent Python/vector facts, written contract, shared exports/build scope and configured CI. The reviewer authored accountIntent.ts and did not review its own production implementation here. No functional test, compiler or oracle execution was performed by this review.

The seven source bindings are recorded in cross-review.json and match the formal runtime report. No unresolved findings remain in this scoped engineering review.

Root tests preserve the complete old 87-case/4-statement contract while exercising the new implementation. The independent new 160-case host corpus has 29 successes and 131 refusals, three literal integer anchors, and no regenerated facts. JSON carrier checks cover all characters rather than relying on a permissive terminal regex anchor.

The actual Node-only probes cover descriptors/getters/proxies, exact Uint8Array/backing types, shared/resizable/detached storage, offset views, ownership, budget priority, 1204 proper prefixes, and BigInt/nonfinite rejections. Python explicitly does not model those JS runtime objects.

Before the formal run, root corrected metadata assertions and the test helper hex terminator check; the reference author strengthened complete metadata, case counts, unique IDs and anchors. These were static harness/reference refinements, with initial generation and revision evidence retained. They were not Go or Node test failures and did not relax production behavior.

The formal evidence records 12 actual command exits of zero, 15 stable source bindings and Node 7 top-level tests / 302 passing tests. React Native Babel output ran under Node. Hermes produced HBC version 98 and a dump; no Hermes/device execution occurred.

Shared exports, shared tsc inclusion and existing client test discovery keep both clients on the same module. Remote CI, real UI/simulation, device signing, funds state, complete protocol freeze and native Android/iOS remain outside this review. Windows product delivery stays canceled.
