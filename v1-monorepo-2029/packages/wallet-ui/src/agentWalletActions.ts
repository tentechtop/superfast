/**
 * Public Agent intent coordination. The product currently has no trusted
 * account/asset, simulation, custody-signing, submission or receipt adapter.
 * This module therefore grants no funds authority and never invents those
 * ports. Navigation is the sole executable application operation supplied here.
 */
import { containsRecoveryWords } from './bip39SecretGuard';

export type AgentWalletOperation =
  'context' | 'account' | 'transfer_draft' | 'open_wallet' | 'open_records';
export type AgentWalletStage =
  'needs_input' | 'blocked' | 'ready_to_open' | 'opened' | 'paused' | 'cancelled';
export type AgentWalletTarget = 'wallet' | 'records';
export type AgentWalletMissing =
  | 'recipient'
  | 'amount'
  | 'asset'
  | 'wallet_identity'
  | 'trusted_network'
  | 'trusted_account'
  | 'asset_metadata'
  | 'simulation'
  | 'native_signing'
  | 'submission'
  | 'final_receipt'
  | 'ui_navigation';
export type AgentWalletIntent = {
  readonly recipient: string | null;
  readonly amount: string | null;
  readonly asset: string | null;
};
export type AgentWalletAction = {
  readonly id: string;
  readonly taskId: string;
  readonly stepId: string;
  readonly operation: AgentWalletOperation;
  readonly stage: AgentWalletStage;
  readonly title: string;
  readonly missing: readonly AgentWalletMissing[];
  readonly intent: AgentWalletIntent | null;
  readonly uiTarget: AgentWalletTarget | null;
};
export type AgentWalletRequest = {
  readonly taskId: string;
  readonly stepId: string;
  readonly operation: AgentWalletOperation;
  readonly arguments: unknown;
};
export type AgentWalletInvalidation =
  'background' | 'blur' | 'context_changed' | 'cancelled' | 'timeout' | 'closed';
export class AgentWalletActionError extends Error {
  constructor(readonly code: 'INVALID_INPUT' | 'INVALID_ACTION') {
    super(code);
    this.name = 'AgentWalletActionError';
  }
}

const operations: readonly AgentWalletOperation[] = [
  'context',
  'account',
  'transfer_draft',
  'open_wallet',
  'open_records',
];
const stages: readonly AgentWalletStage[] = [
  'needs_input',
  'blocked',
  'ready_to_open',
  'opened',
  'paused',
  'cancelled',
];
const missingNames: readonly AgentWalletMissing[] = [
  'recipient',
  'amount',
  'asset',
  'wallet_identity',
  'trusted_network',
  'trusted_account',
  'asset_metadata',
  'simulation',
  'native_signing',
  'submission',
  'final_receipt',
  'ui_navigation',
];
const transferMissing: readonly AgentWalletMissing[] = Object.freeze([
  'wallet_identity',
  'trusted_network',
  'trusted_account',
  'asset_metadata',
  'simulation',
  'native_signing',
  'submission',
  'final_receipt',
]);
const titles = Object.freeze({
  context: '钱包上下文尚未接通',
  account: '可信账户查询尚未接通',
  transfer_draft: '转账准备受阻',
  open_wallet: '打开钱包',
  open_records: '打开记录',
});
const publicTitles = new Set([
  ...Object.values(titles),
  '请补全转账信息',
  '页面暂不可用',
  '任务已暂停',
  '任务已取消',
]);

function fail(code: 'INVALID_INPUT' | 'INVALID_ACTION'): never {
  throw new AgentWalletActionError(code);
}
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
  const prototype = Object.getPrototypeOf(value) as unknown;
  if (prototype !== Object.prototype && prototype !== null) throw new Error();
  const own = Reflect.ownKeys(value);
  if (
    own.length !== keys.length ||
    own.some((key) => typeof key !== 'string' || !keys.includes(key))
  )
    throw new Error();
  const result: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value'))
      throw new Error();
    result[key] = descriptor.value as unknown;
  }
  return result;
}
function publicText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !/[\u0000-\u001f\u007f]/.test(value) &&
    !/sk-[A-Za-z0-9_-]{8,}|-----BEGIN .*PRIVATE KEY-----|(?:mnemonic|seed phrase|助记词)\s*[:=]|(?:private[_ -]?key|私钥)\s*[:=]/i.test(
      value,
    ) &&
    !containsRecoveryWords(value)
  );
}
function identifier(value: unknown): value is string {
  return publicText(value) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
}
function recipient(value: unknown): value is string {
  return typeof value === 'string' && /^(?:0x)?[0-9a-fA-F]{40}$/.test(value);
}
function decimal(value: unknown): value is string {
  // Preserve the exact unverified decimal spelling. There is no asset precision
  // source, so this cannot be converted to smallest units or a declaration.
  return (
    typeof value === 'string' &&
    /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value) &&
    /[1-9]/.test(value)
  );
}
function intentCopy(value: unknown, allowInvalid: boolean): AgentWalletIntent {
  const fields = record(value, ['recipient', 'amount', 'asset']);
  for (const item of Object.values(fields))
    if (item !== null && !publicText(item)) throw new Error();
  const copied = {
    recipient: recipient(fields.recipient) ? fields.recipient : null,
    amount: decimal(fields.amount) ? fields.amount : null,
    asset: publicText(fields.asset) ? fields.asset : null,
  };
  if (
    !allowInvalid &&
    Object.keys(copied).some((key) => copied[key as keyof typeof copied] !== fields[key])
  )
    throw new Error();
  return Object.freeze(copied);
}
function owned(action: AgentWalletAction): AgentWalletAction {
  return Object.freeze({
    ...action,
    missing: Object.freeze([...action.missing]),
    intent: action.intent === null ? null : Object.freeze({ ...action.intent }),
  });
}
function paused(action: AgentWalletAction): AgentWalletAction {
  return owned({ ...action, stage: 'paused', title: '任务已暂停' });
}
function prerequisites(
  operation: AgentWalletOperation,
  intent: AgentWalletIntent | null,
): AgentWalletMissing[] {
  if (operation === 'context') return ['wallet_identity', 'trusted_network', 'asset_metadata'];
  if (operation === 'account')
    return ['wallet_identity', 'trusted_network', 'trusted_account', 'asset_metadata'];
  if (intent !== null) {
    const fields = (['recipient', 'amount', 'asset'] as const).filter(
      (key) => intent[key] === null,
    );
    return fields.length > 0 ? fields : [...transferMissing];
  }
  return [];
}

/** Strict public-data copy. Validation does not acknowledge or execute anything. */
export function validateAgentWalletAction(value: unknown): AgentWalletAction {
  try {
    const f = record(value, [
      'id',
      'taskId',
      'stepId',
      'operation',
      'stage',
      'title',
      'missing',
      'intent',
      'uiTarget',
    ]);
    if (
      !identifier(f.taskId) ||
      !identifier(f.stepId) ||
      f.id !== `wallet:${f.taskId}:${f.stepId}` ||
      !operations.includes(f.operation as AgentWalletOperation) ||
      !stages.includes(f.stage as AgentWalletStage) ||
      typeof f.title !== 'string' ||
      !publicTitles.has(f.title) ||
      !Array.isArray(f.missing) ||
      Object.getPrototypeOf(f.missing) !== Array.prototype ||
      f.missing.length > missingNames.length ||
      Reflect.ownKeys(f.missing).length !== f.missing.length + 1
    )
      throw new Error();
    const seen = new Set<AgentWalletMissing>();
    for (let index = 0; index < f.missing.length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(f.missing, index);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new Error();
      const name = descriptor.value as unknown;
      if (
        !missingNames.includes(name as AgentWalletMissing) ||
        seen.has(name as AgentWalletMissing)
      )
        throw new Error();
      seen.add(name as AgentWalletMissing);
    }
    const operation = f.operation as AgentWalletOperation;
    const stage = f.stage as AgentWalletStage;
    const intent = operation === 'transfer_draft' ? intentCopy(f.intent, false) : null;
    const target =
      operation === 'open_wallet' ? 'wallet' : operation === 'open_records' ? 'records' : null;
    if (
      f.uiTarget !== target ||
      (operation !== 'transfer_draft' && f.intent !== null) ||
      ((stage === 'ready_to_open' || stage === 'opened') && target === null) ||
      (stage === 'needs_input' && operation !== 'transfer_draft')
    )
      throw new Error();
    const expected = prerequisites(operation, intent);
    const actual = [...seen];
    const ordinaryMissing = actual.join() === expected.join();
    const fieldMissing = intent !== null && Object.values(intent).some((item) => item === null);
    if (
      stage === 'needs_input' &&
      (!fieldMissing || !ordinaryMissing || f.title !== '请补全转账信息')
    )
      throw new Error();
    if (
      stage === 'blocked' &&
      (target === null
        ? !ordinaryMissing || fieldMissing || f.title !== titles[operation]
        : actual.join() !== 'ui_navigation' || f.title !== '页面暂不可用')
    )
      throw new Error();
    if (
      (stage === 'ready_to_open' || stage === 'opened') &&
      (actual.length !== 0 || f.title !== titles[operation])
    )
      throw new Error();
    if (stage === 'paused' && f.title !== '任务已暂停') throw new Error();
    if (stage === 'cancelled' && f.title !== '任务已取消') throw new Error();
    const action = owned({
      id: f.id as string,
      taskId: f.taskId,
      stepId: f.stepId,
      operation,
      stage,
      title: f.title,
      missing: [...seen],
      intent,
      uiTarget: target,
    });
    return action;
  } catch {
    fail('INVALID_ACTION');
  }
}

/** Read-path normalization only: restored navigation is stale and never auto-opens. */
export function restoreAgentWalletAction(value: unknown): AgentWalletAction {
  const action = validateAgentWalletAction(value);
  return action.stage === 'ready_to_open' || action.stage === 'opened' ? paused(action) : action;
}

/** No review/confirm/consume/sign/submit/advance capability is accepted. */
export function createAgentWalletActions(ports: {
  navigate(target: AgentWalletTarget): void | Promise<void>;
}) {
  let epoch = 0;
  let closed = false;
  function invalidate(reason: AgentWalletInvalidation): void {
    if (
      !['background', 'blur', 'context_changed', 'cancelled', 'timeout', 'closed'].includes(reason)
    )
      fail('INVALID_INPUT');
    if (epoch === Number.MAX_SAFE_INTEGER || reason === 'closed') closed = true;
    else epoch++;
  }
  async function run(
    input: AgentWalletRequest,
    current: () => boolean,
  ): Promise<AgentWalletAction> {
    let action: AgentWalletAction;
    try {
      const f = record(input, ['taskId', 'stepId', 'operation', 'arguments']);
      if (
        !identifier(f.taskId) ||
        !identifier(f.stepId) ||
        !operations.includes(f.operation as AgentWalletOperation)
      )
        throw new Error();
      const operation = f.operation as AgentWalletOperation;
      const intent = operation === 'transfer_draft' ? intentCopy(f.arguments, true) : null;
      if (intent === null) record(f.arguments, []);
      const missing = prerequisites(operation, intent);
      const target =
        operation === 'open_wallet' ? 'wallet' : operation === 'open_records' ? 'records' : null;
      const needsInput =
        intent !== null &&
        ['recipient', 'amount', 'asset'].some((key) => missing.includes(key as AgentWalletMissing));
      action = owned({
        id: `wallet:${f.taskId}:${f.stepId}`,
        taskId: f.taskId,
        stepId: f.stepId,
        operation,
        stage: target !== null ? 'ready_to_open' : needsInput ? 'needs_input' : 'blocked',
        title: needsInput ? '请补全转账信息' : titles[operation],
        missing,
        intent,
        uiTarget: target,
      });
    } catch {
      fail('INVALID_INPUT');
    }
    const started = epoch;
    function live(): boolean {
      try {
        return !closed && epoch === started && current() === true;
      } catch {
        return false;
      }
    }
    if (!live()) return paused(action);
    if (action.uiTarget !== null) {
      try {
        await ports.navigate(action.uiTarget);
      } catch {
        if (!live()) return paused(action);
        return owned({
          ...action,
          stage: 'blocked',
          title: '页面暂不可用',
          missing: ['ui_navigation'],
        });
      }
      if (!live()) return paused(action);
      // The host may deliberately queue navigation until its task CAS commits.
      // This acknowledges only the request, never an already presented screen.
    }
    return action;
  }
  return Object.freeze({
    run,
    cancel(value: AgentWalletAction): AgentWalletAction {
      const action = validateAgentWalletAction(value);
      invalidate('cancelled');
      return owned({ ...action, stage: 'cancelled', title: '任务已取消' });
    },
    resume(value: AgentWalletAction, current: () => boolean): Promise<AgentWalletAction> {
      const action = validateAgentWalletAction(value);
      if (action.stage === 'cancelled') return Promise.resolve(action);
      // Re-evaluate only public intent/navigation. No signed transaction is
      // accepted here, so unknown delivery cannot trigger signing or resending.
      return run(
        {
          taskId: action.taskId,
          stepId: action.stepId,
          operation: action.operation,
          arguments: action.intent ?? {},
        },
        current,
      );
    },
    invalidate,
  });
}
