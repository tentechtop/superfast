import {
  isSuperfastNetwork,
  normalizeChainId,
  normalizeEndpoint,
  verifySuperfastNetwork,
} from './network';
import { loadSuperfastProfile } from './profileStorage';

export interface NetworkBinding {
  chainId: string;
  rpcUrl: string;
  name?: string;
  symbol?: string;
}

/** Rechecks the transaction's bound RPC, not the currently selected UI network. */
export async function verifyTransactionNetwork(
  readBinding: () => NetworkBinding,
): Promise<void> {
  const binding = readBinding();
  // Ordinary MetaMask networks retain their upstream behavior.
  const candidate = isSuperfastNetwork(binding.name, binding.symbol);
  try {
    normalizeChainId(binding.chainId);
  } catch (error) {
    if (candidate) throw error;
    return;
  }
  // Corrupt metadata/storage failures propagate rather than disabling the guard.
  const profile = await loadSuperfastProfile(binding.chainId);
  if (!candidate && !profile) return;
  if (
    !profile ||
    profile.chainId !== normalizeChainId(binding.chainId) ||
    profile.rpcUrl !== normalizeEndpoint(binding.rpcUrl) ||
    binding.symbol !== 'SFAST'
  ) {
    throw new Error(
      'Configure and verify all three superfast endpoints before signing.',
    );
  }
  await verifySuperfastNetwork(profile);
  const latestProfile = await loadSuperfastProfile(binding.chainId);
  const after = readBinding();
  if (
    JSON.stringify(after) !== JSON.stringify(binding) ||
    JSON.stringify(latestProfile) !== JSON.stringify(profile)
  ) {
    throw new Error(
      'Network configuration changed during verification. Review the transaction again.',
    );
  }
}
