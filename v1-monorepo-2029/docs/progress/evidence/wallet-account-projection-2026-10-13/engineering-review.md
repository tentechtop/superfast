# Wallet account projection independent engineering review

Status: **passed** for the bounded new consumer and Android diagnostic packet, 2026-10-13T04:54:59.847Z. Reviewer: /root/native_review_lifecycle_review. Professional approval, full protocol freeze, production acceptance and milestone completion remain **false**. Unresolved evidence findings: 0.

Current source bytes agree with all 15 producer bindings in revised validation, build and native run; the independent source review's 17 bindings remain exact. Root's actual revised consumer validation is 202/202, with six exit-0 commands. Root's native build has six exit-0 commands. The 15 device commands contain 14 exit-0 results and one expected exit-1 pm-path query because the isolated package was initially absent. All listed stdout/stderr bytes and hashes were verified. The reviewer did not repeat these commands.

APK 17403549 bytes / SHA-256 580fa40e28dab5e3031dd81ee3700c59e082c6e9c98fc10dd4f76c7388e6ca13 is byte-for-byte identical to the pulled installed base.apk. Independent ZIP inspection associates the exact 1179896-byte Hermes HBC98 bundle (56a5e9aa8ded020edc1276ea16f35759e38a1283a43c96ad41ae961b29882d2c) and ten x86_64 ELF libraries, including Hermes. Actual aapt/apksigner raw records identify the diagnostic AppId, x86_64, debug v2 signature and absence of INTERNET permission. Product configuration hashes remain unchanged.

Packager, compiler and composed map files match their recorded bytes; recomputed composition equals the composed map. Packager sourcesContent exactly matches codec, amount helpers, calculator, runner, entry and complete unchanged plan/classification fact corpus. This verifies file association without running application logic.

Actual selected emulator-5554 / superfast-m0-preview / Android16 API36 x86_64 installs and cold-launches com.superfastwallet.projectiondiagnostic. PID raw is 6190. One complete RESULT line scoped to PID6190 equals both native-result.json and native-run.json: Release Hermes, bytecode98, **100/100 cases**, **10529 assertions**, 75 plan facts (16 successes/59 refusals), 16 classification facts, zero errors. All signing/application/funds flags remain false. Successful case names are explicitly omitted from the condensed result; cases=[] does not mean no cases ran, and this review does not claim those omitted names were logged.

The reviewer viewed the saved screenshot: visible passed result, 100/100, 75/16 facts, Hermes=true, candidate boundary and full summary agree with the raw packet. Screenshot bytes equal actual screencap stdout.

**Review correction retained:** the original pinned RN-Babel module passed all 29 newly added line-terminator tests with exit0. The earlier end-anchor vulnerability inference is withdrawn. The helper expected exit1 and asserted after saving the passing TAP streams; that is an orchestration expectation failure, not a product defect. The explicit character-check rewrite is a refactor with added boundary coverage. Original reports, raw streams, preserved core source and explicit original test-byte unavailability records remain intact.

No suite, Go/Python program, build or ADB operation was performed by this reviewer. Only read-only file hashes, archive extraction, source-map data composition and screenshot inspection were performed. The evidence does not establish real wallet funds, trusted ledger history, signatures, durable chain execution, full protocol freeze, production release or professional security approval.

Source binding digest: 0bb787644ea2fd9e8cbfbecdba100617708ce59b7bf4722819e837bc91a90861. Precise source, APK, map, library, command, packet and raw-stream bindings are in engineering-review.json.
