import { useEffect } from 'react';
import { addressUtils } from '@rabby-wallet/base-utils';
import { useRegressionScenarioRuntime } from '@/devtools/regressionScenarios/react';
import { readSuperfastLocalInput } from './scenarios/superfastLocalInput';
import type { SuperfastApprovalBoundary } from './superfastApproval.types';

/** Uses the same approval handler as the visible footer; never signs directly. */
export function useSuperfastApproval(boundary: SuperfastApprovalBoundary) {
  const scenario = useRegressionScenarioRuntime();
  useEffect(() => {
    if (
      !scenario.active ||
      scenario.scenario !== 'send-transfer' ||
      scenario.params.broadcast !== 'true' ||
      !scenario.params.localCosmosChainId ||
      !boundary.ready
    ) {
      return;
    }
    let input: ReturnType<typeof readSuperfastLocalInput>;
    try {
      input = readSuperfastLocalInput(scenario.params);
    } catch {
      return;
    }
    const tx = boundary.transaction;
    if (
      boundary.chainId !== input.chain.id ||
      Number(tx.chainId) !== input.chain.id ||
      !addressUtils.isSameAddress(boundary.accountAddress, input.fromAddress) ||
      !addressUtils.isSameAddress(tx.from, input.fromAddress) ||
      !addressUtils.isSameAddress(tx.to, input.toAddress) ||
      (tx.data && tx.data !== '0x')
    ) {
      return;
    }
    try {
      if (BigInt(tx.value || '0') !== input.raw) {
        return;
      }
    } catch {
      return;
    }
    if (!scenario.claimOnce('superfast-testnet-approval-submit')) {
      return;
    }
    scenario.report('assertion', {
      assertion: 'superfast-testnet-approval-bound',
      passed: true,
      valueAsfast: input.raw.toString(),
      chainId: input.chain.id,
    });
    void boundary.submit().catch(() =>
      scenario.report('assertion', {
        assertion: 'superfast-testnet-approval-submit',
        passed: false,
      }),
    );
  }, [boundary, scenario]);
}
