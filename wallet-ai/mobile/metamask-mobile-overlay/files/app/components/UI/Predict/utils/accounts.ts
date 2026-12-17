/**
 * Account utilities for Perps components
 * Handles account selection and EVM account filtering
 */
import { isEvmAccountType } from '@metamask/keyring-api';
import Engine from '../../../../core/Engine';

/**
 * Gets the EVM account from the selected account group
 * Extracts the duplicated pattern used throughout PerpsController
 *
 * @returns EVM account or null if not found
 */
export const getEvmAccountFromSelectedAccountGroup = () => {
  // The hook is mounted at the application root, while Engine is initialized
  // asynchronously during cold start. Reading Engine.context during that
  // window throws and turns a recoverable startup race into the full-screen
  // "Engine does not exist" error. Treat the account as unavailable until the
  // next render after initialization instead of crashing the app.
  try {
    const accounts =
      Engine.context?.AccountTreeController?.getAccountsFromSelectedAccountGroup?.() ??
      [];
    const evmAccount = accounts.find(
      (account) => account && isEvmAccountType(account.type),
    );

    return evmAccount || null;
  } catch {
    return null;
  }
};
