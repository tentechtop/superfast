import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  decodeProfile,
  normalizeChainId,
  SuperfastProfile,
  validateProfile,
} from './network';

// Stores public endpoint metadata only, never accounts, passwords or wallet keys.
const prefix = 'superfast.network.v1.';

export async function loadSuperfastProfile(
  chainId: string,
): Promise<SuperfastProfile | undefined> {
  const id = normalizeChainId(chainId);
  const value = await AsyncStorage.getItem(prefix + id);
  if (value === null) return undefined;
  const profile = decodeProfile(JSON.parse(value));
  if (profile.chainId !== id)
    throw new Error('Persisted network binding does not match.');
  return profile;
}

export async function saveSuperfastProfile(
  profile: SuperfastProfile,
): Promise<void> {
  const normalized = validateProfile(profile);
  await AsyncStorage.setItem(
    prefix + normalized.chainId,
    JSON.stringify(normalized),
  );
}

export async function removeSuperfastProfile(chainId: string): Promise<void> {
  await AsyncStorage.removeItem(prefix + normalizeChainId(chainId));
}
