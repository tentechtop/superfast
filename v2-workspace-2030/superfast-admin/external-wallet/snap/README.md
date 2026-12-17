# superfast Native Wallet — unpublished review candidate

Native Ed25519 SFAST wallet. The companion app runs locally at http://127.0.0.1:39765; only this exact origin is permitted. Supports public address discovery and one explicitly confirmed System transfer intent. No Ethereum transactions, arbitrary messages, network access or exported private keys.

This package is prepared locally, not published to npm or allowlisted. The proposed npm scope has not been verified as controlled by the project. Source availability, repository URL, approved third-party audit and support/escalation contacts remain release blockers. The source workspace stays private:true. A generated npm archive is a review artifact, not authorization to publish.

Permissions: snap_getBip32Entropy for ed25519 m/44'/501'/0'/0'; snap_dialog; snap_manageState; endowment:rpc for the fixed local origin. Key management requires the MetaMask protected-permission allowlist and an approved third-party audit. Local tests or Snapper scans do not replace that audit.

The derivation and native wire match the existing desktop SFAST wallet. Account models are not Ethereum or Solana compatibility claims. Keep wallet files and existing data; no migration is performed. Rejecting confirmation signs nothing. The companion verifies signatures, authoritative fees, current chain identity and simulation before broadcasting, then queries finality by transaction ID without automatic re-signing.

Signed-request records are bounded to 512; exhaustion refuses further signatures and retains replay records. Do not clear storage/reinstall to bypass the limit while transactions are unresolved. Operational capacity/migration behavior must be assessed in the production audit. Errors/timeouts do not prove a transfer failed; query the recorded transaction ID before considering another payment.

For a self-contained generated candidate: npm ci --ignore-scripts; npm run build; npm test. The included shared/native-wallet.mjs is a hash-verified generated copy of the workspace's single public codec; snap.config.js resolves that copy when present. npm-shrinkwrap.json pins the audit/build dependencies. There are no lifecycle publishing scripts. Do not publish this candidate without completing release-metadata and re-running the release gates.
