# superfast Desktop extension

This is the complete RabbyX source pinned to `2b3f0f0ac5ddb2138966f41e52c337f61d6d08de`, used by the adjacent official RabbyDesktop fork. Preserve its keyring, UI, approval and desktop bridge architecture; do not substitute the earlier independent WalletService.

Read the parent wallet constraints and LICENSE. Keep upstream copyrights, use superfast product branding, disable upstream telemetry and publishing. Never use upstream credentials. This is an MV2 desktop extension, not the Chrome/Edge MV3 deliverable. Build through `tools/build-superfast.cjs`; do not run upstream publication scripts. Test with fresh temporary identities only. The parent desktop must validate every IPC sender and extension identity; DApp contexts must not receive the internal wallet-controller bridge.

SFAST has 18 decimals. User-added superfast networks must bind their expected Cosmos and EVM chain identities to their explicit RPC endpoints. Do not invent a mainnet endpoint, migrate old wallets, or start old chains. Build outputs, caches, local settings and wallet data are never source artifacts.
