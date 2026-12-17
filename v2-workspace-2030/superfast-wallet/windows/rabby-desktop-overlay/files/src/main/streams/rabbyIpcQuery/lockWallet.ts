import { PasswordStatus } from '@/isomorphic/wallet/lock';
import { rabbyxQuery } from './_base';

export async function getRabbyxLockInfo(): Promise<RabbyDesktopLockInfo> {
  return { pwdStatus: PasswordStatus.Custom };
}
export async function setupWalletPassword(newPassword: string) {
  if (typeof newPassword !== 'string' || newPassword.length < 8) return { error: 'Password must contain at least 8 characters' };
  try {
    if (await rabbyxQuery('walletController.isBooted', [])) return { error: 'Use Change Password for an existing wallet' };
    await rabbyxQuery('walletController.boot', [newPassword]);
    return { error: '' };
  } catch { return { error: 'Failed to set password' }; }
}
export async function updateWalletPassword(oldPassword: string, newPassword: string) {
  if (typeof newPassword !== 'string' || newPassword.length < 8) return { error: 'Password must contain at least 8 characters' };
  try {
    await rabbyxQuery('walletController.verifyPassword', [oldPassword]);
    await rabbyxQuery('walletController.updatePassword', [oldPassword, newPassword]);
    return { error: '' };
  } catch { return { error: 'Failed to change password' }; }
}
export async function cancelCustomPassword(_currentPassword: string) {
  return { error: 'superfast Wallet requires a password; password removal is disabled' };
}
// Kept for upstream startup compatibility. Fresh wallets use the original set-password page.
export async function tryAutoUnlockRabbyX() {
  await rabbyxQuery('walletController.isBooted', []);
  return { useBuiltInPwd: false };
}
