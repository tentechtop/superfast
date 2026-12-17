# EVM integration fixtures

These fixtures run through `vm.Runtime.Execute`, native EVM1 envelopes and the persisted realm adapter. Each call constructs a new geth StateDB from the preceding serialized native account. They are excluded from the production template registry. `runtime/evm_integration_test.go` also exercises ERC1155 using actual signed native wire transactions, fees and failure receipts.

`Standards.sol` uses the **actual OpenZeppelin Contracts 5.4.0** ERC1155Supply, UUPSUpgradeable and ERC1967Proxy implementations. The fixture supplies mint authorization, initialization and callback adversaries. The upstream MIT license is in `OPENZEPPELIN-LICENSE`. Reference semantics: [ERC1155](https://eips.ethereum.org/EIPS/eip-1155), [OpenZeppelin proxies](https://docs.openzeppelin.com/contracts/5.x/api/proxy), [CREATE2](https://eips.ethereum.org/EIPS/eip-1014) and [Cancun SELFDESTRUCT](https://eips.ethereum.org/EIPS/eip-6780).

`DeFi.sol` contains project-owned integration workloads: an ERC20 constant-product AMM with LP shares, two-pool routing, flash repayment/callbacks, and an oracle-priced collateral lending market with debt shares, time-dependent interest, partial/full repayment, close-factor liquidation and malicious-token callbacks. The Go tests check independent integer quotes, token conservation, full cross-contract rollback and deterministic replay. These are **test workloads, not deployments or audits of Uniswap, Aave or any production lending protocol**. In particular, their economic simplifications are not a production product specification.

The precompile directory retains byte-for-byte upstream geth v1.17.8 vectors, source URLs and SHA-256 in its manifest, and upstream LGPL/GPL license texts. All 107 success and four malformed-input vectors are exercised through this chain's adapter. SHA256, RIPEMD160 and identity have independent standard-library expectations. Tests cover all ten Cancun addresses, direct and forwarded gas limits, invalid curve points/pairing/KZG proofs, and the native return-data boundary. The upstream eight-million-gas BLAKE2 vector is expected to fail under the existing 1,400,000 native transaction budget; the budget is not increased to make that vector execute. [EIP4844 point evaluation](https://eips.ethereum.org/EIPS/eip-4844).

Rebuild only when deliberately updating fixtures:

```powershell
cd vm/testdata/evm-integration
npm ci --ignore-scripts --no-audit --no-fund
npm run build
```

The compiler is pinned to solc 0.8.37, Cancun, optimizer runs=200, viaIR=true. `package-lock.json` pins npm tarball integrity; artifacts record source and lock hashes. Regular Go tests require neither Node nor npm downloads. The rebuild checks compiler/dependency versions; rebuilding twice must produce identical artifact bytes. The provenance test rejects changes to local Solidity sources/lock without rebuilding. Upstream source hashes remain available for audit.

Run from the repository root:

```powershell
go test ./vm ./runtime -count=1
go test ./vm -run '^$' -fuzz '^FuzzEVMERC1155TransferSequence$' -fuzztime 20s -parallel 4
go test ./vm -run '^$' -fuzz '^FuzzEVMPrecompileNativeReturnBoundary$' -fuzztime 20s -parallel 4
```

ERC1155 fuzzing checks a bounded randomized transfer/approval sequence against an independent balance model. Precompile fuzzing checks SHA256/identity inputs and atomic rejection above the native 1024-byte return limit. These bounded runs and selected upstream vectors do not constitute the complete Ethereum execution-spec suite, exhaustive opcode coverage, protocol audits, or WAN/stress acceptance.
