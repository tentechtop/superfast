// Independent finite host-recovery abstraction; no node or SafetyCore imports.
export const MODEL_VERSION = '0.1.0';
export const CONTEXT = 'network:test/genesis:G/H:1/rules:R/set:S/parent:P';
export const KEY_ID = 'consensus-key-1';
export const MUTATIONS = [
  'sign-before-durable',
  'restart-clear-journal',
  'restart-clear-lock',
  'restart-clear-exit',
  'publish-before-commit',
  'recovery-reapply',
  'send-before-outbox',
];
export function makeConfig(input = {}) {
  const config = {
    world: 'A',
    maxView: 1,
    maxCrashes: 1,
    maxSends: 2,
    slice: 'recovery',
    mutation: null,
    assumption: null,
    ...input,
  };
  if (!['A', 'B'].includes(config.world)) throw new Error('world must be A/B');
  if (![0, 1].includes(config.maxView)) throw new Error('maxView must be 0/1');
  if (!Number.isInteger(config.maxCrashes) || config.maxCrashes < 0 || config.maxCrashes > 3)
    throw new Error('maxCrashes must be an integer 0..3');
  if (![1, 2].includes(config.maxSends)) throw new Error('maxSends must be 1/2');
  if (!['prepare', 'recovery'].includes(config.slice)) throw new Error('unknown slice');
  if (config.slice === 'prepare' && config.maxView !== 0)
    throw new Error('prepare slice requires maxView=0');
  if (config.mutation !== null && !MUTATIONS.includes(config.mutation))
    throw new Error('unknown mutation');
  if (
    config.assumption !== null &&
    !['hidden-rollback', 'hidden-clone'].includes(config.assumption)
  )
    throw new Error('unknown assumption break');
  return config;
}
export const blockId = (block) => (block === 'A' ? 1 : block === 'B' ? 2 : 0);
export const blockName = (block) => (block === 1 ? 'A' : block === 2 ? 'B' : null);
export const lockId = (view, block) => 1 + 2 * view + block - 1;
export const lockView = (lock) => (lock === 0 ? -1 : Math.floor((lock - 1) / 2));
export const lockBlock = (lock) => (lock === 0 ? 0 : 1 + ((lock - 1) % 2));
export function atomId(phase, view, block) {
  if (phase === 'EXIT') return 8 + view - 1;
  return view * 4 + (phase === 'COMMIT' ? 2 : 0) + block - 1;
}
export function atom(atomIndex) {
  if (atomIndex >= 8)
    return { keyId: KEY_ID, context: CONTEXT, phase: 'EXIT', target: atomIndex - 7 };
  return {
    keyId: KEY_ID,
    context: CONTEXT,
    phase: atomIndex % 4 >= 2 ? 'COMMIT' : 'PREPARE',
    view: Math.floor(atomIndex / 4),
    block: blockName(1 + (atomIndex % 2)),
  };
}
// Typed injective bytes, NOT a cryptographic signature or BLS determinism claim.
export const signatureBytes = (index) =>
  JSON.stringify({ ...atom(index), signature: `abstract-sig-${index}` });
const bit = (index) => 1 << index;
export const contains = (mask, index) => (mask & bit(index)) !== 0;
export function emptyImage() {
  return {
    context: CONTEXT,
    entry: 0,
    floor: 0,
    exit: 0,
    lock: 0,
    journal: [0, 0, 0, 0],
    justify: [-1, -1],
    exitJournal: 0,
    outbox: 0,
    final: 0,
    intent: 0,
    state: 0,
    receipt: 0,
    complete: 0,
    applied: 0,
  };
}
export function initialState() {
  return {
    mode: 'recovering',
    disk: emptyImage(),
    local: emptyImage(),
    pending: null,
    required: emptyImage(),
    cache: 0,
    signed: 0,
    sent: Array(10).fill(0),
    effects: 0,
    published: 0,
    crashes: 0,
    knownHazard: null,
    rollbackUsed: false,
    cloneUsed: false,
  };
}
const clone = (value) => structuredClone(value);
const slot = (phase, view) => 2 * view + (phase === 'COMMIT' ? 1 : 0);
function safePrepare(image, view, block, justify) {
  const justifiedView = justify < 0 ? -1 : Math.floor(justify / 2);
  if (justify !== -1 && (justifiedView >= view || block !== lockBlock(justify + 1))) return false;
  return (
    image.lock === 0 || lockBlock(image.lock) === block || justifiedView > lockView(image.lock)
  );
}
function inputJustifications(config, view, block) {
  // Certificate world is a premise: no alternate conflicting FinalProof is generated.
  return view > 0 && block === blockId(config.world) ? [-1, lockId(0, block) - 1] : [-1];
}
function canSign(state, index, config, allowPending = false) {
  if (state.mode !== 'ready' || state.knownHazard || (!allowPending && state.pending)) return false;
  const a = atom(index);
  const image = allowPending ? (state.pending?.image ?? state.local) : state.local;
  if (image.context !== CONTEXT || image.final) return false;
  if (a.phase === 'EXIT') return (image.exitJournal & bit(a.target - 1)) !== 0;
  const b = blockId(a.block);
  if (a.view !== image.entry || a.view < image.floor || a.view < image.exit) return false;
  if (image.journal[slot(a.phase, a.view)] !== b) return false;
  if (a.phase === 'PREPARE') return safePrepare(image, a.view, b, image.justify[a.view]);
  return (
    lockBlock(image.lock) === b &&
    lockView(image.lock) >= a.view &&
    (image.journal[slot('PREPARE', a.view)] === 0 ||
      image.journal[slot('PREPARE', a.view)] === b) &&
    b === blockId(config.world)
  );
}
function validLocalImage(image, config) {
  if (
    image.context !== CONTEXT ||
    image.entry > config.maxView ||
    image.floor !== image.entry ||
    image.exit < image.floor
  )
    return false;
  if (
    image.lock &&
    (lockView(image.lock) > image.entry || lockBlock(image.lock) !== blockId(config.world))
  )
    return false;
  for (let v = 0; v <= 1; v += 1) {
    if (
      image.journal[2 * v + 1] &&
      image.journal[2 * v] &&
      image.journal[2 * v + 1] !== image.journal[2 * v]
    )
      return false;
    if (
      image.journal[2 * v + 1] &&
      (lockView(image.lock) < v || lockBlock(image.lock) !== image.journal[2 * v + 1])
    )
      return false;
    for (let phaseIndex = 0; phaseIndex <= 1; phaseIndex += 1) {
      const b = image.journal[2 * v + phaseIndex];
      if (b && v > image.entry) return false;
    }
  }
  for (let index = 0; index < 10; index += 1) {
    if (!contains(image.outbox, index)) continue;
    const a = atom(index);
    if (
      a.phase === 'EXIT'
        ? !(image.exitJournal & bit(a.target - 1))
        : image.journal[slot(a.phase, a.view)] !== blockId(a.block)
    )
      return false;
  }
  const committed = [image.state, image.receipt, image.complete, image.applied];
  if (committed.some((b) => b !== committed[0])) return false;
  if (image.complete && (image.intent !== image.complete || image.final !== image.complete))
    return false;
  return !image.final || image.final === blockId(config.world);
}
function write(state, kind, change, details = {}) {
  const image = clone(state.local);
  change(image);
  return { type: 'BeginWrite', kind, ...details, image };
}
export function actions(state, config) {
  const result = [];
  if (state.mode === 'crashed') {
    result.push({ type: 'Restart' });
    if (config.assumption === 'hidden-rollback' && !state.rollbackUsed)
      result.push({ type: 'HiddenRollback' });
    if (config.assumption === 'hidden-clone' && !state.cloneUsed && state.signed & 3)
      result.push({ type: 'HiddenClone' });
    return result;
  }
  if (state.crashes < config.maxCrashes) result.push({ type: 'Crash' });
  if (!state.knownHazard) {
    result.push({ type: 'ObserveHazard', hazard: 'known-rollback' });
    result.push({ type: 'ObserveHazard', hazard: 'clone-signal' });
  }
  if (state.mode === 'recovering') {
    result.push({ type: 'VerifyHistory' });
    return result;
  }
  if (state.mode === 'verified') {
    result.push({ type: 'Enable' });
    return result;
  }
  if (state.mode !== 'ready' || state.knownHazard) return result;
  if (state.pending) {
    result.push({
      type: state.pending.flushed ? 'ReceiveAck' : 'FlushCommit',
      kind: state.pending.kind,
    });
    if (config.mutation === 'sign-before-durable' && state.pending.kind === 'intent') {
      const index = atomId(state.pending.phase, state.pending.view, state.pending.block);
      if (canSign(state, index, config, true) && !contains(state.cache, index))
        result.push({ type: 'Sign', atom: index });
    }
    return result;
  }
  const image = state.local;
  const view = image.entry;
  if (!image.final && view >= image.floor && view >= image.exit) {
    for (const block of [1, 2]) {
      if (!image.journal[2 * view]) {
        for (const justify of inputJustifications(config, view, block)) {
          if (safePrepare(image, view, block, justify))
            result.push(
              write(
                state,
                'intent',
                (next) => {
                  next.journal[2 * view] = block;
                  next.justify[view] = justify;
                },
                { phase: 'PREPARE', view, block, justify },
              ),
            );
        }
      }
    }
    if (config.slice === 'recovery') {
      const block = blockId(config.world);
      if (
        !image.journal[2 * view + 1] &&
        (!image.journal[2 * view] || image.journal[2 * view] === block)
      )
        result.push(
          write(
            state,
            'intent',
            (next) => {
              next.journal[2 * view + 1] = block;
              if (view >= lockView(next.lock)) next.lock = lockId(view, block);
            },
            { phase: 'COMMIT', view, block, certificate: `verified-QC1-${view}-${config.world}` },
          ),
        );
      if (lockView(image.lock) < view)
        result.push(
          write(
            state,
            'lock',
            (next) => {
              next.lock = lockId(view, block);
            },
            { view, block, certificate: `verified-QC1-${view}-${config.world}` },
          ),
        );
    }
  }
  if (!image.final) {
    for (let target = image.entry + 1; target <= config.maxView + 1; target += 1) {
      if (!(image.exitJournal & bit(target - 1)))
        result.push(
          write(
            state,
            'exit',
            (next) => {
              next.exit = Math.max(next.exit, target);
              next.exitJournal |= bit(target - 1);
            },
            { target },
          ),
        );
    }
    if (config.maxView === 1 && view === 0)
      result.push(
        write(
          state,
          'entry',
          (next) => {
            next.entry = 1;
            next.floor = 1;
            next.exit = Math.max(next.exit, 1);
          },
          { view: 1, certificate: 'verified-TC-1' },
        ),
      );
  }
  for (let index = 0; index < 10; index += 1) {
    if (canSign(state, index, config) && !contains(state.cache, index))
      result.push({ type: 'Sign', atom: index });
    if (contains(state.cache, index) && !contains(image.outbox, index))
      result.push(
        write(
          state,
          'outbox',
          (next) => {
            next.outbox |= bit(index);
          },
          { atom: index },
        ),
      );
    if (
      (contains(image.outbox, index) ||
        (config.mutation === 'send-before-outbox' && contains(state.cache, index))) &&
      state.sent[index] < config.maxSends
    )
      result.push({
        type: 'Send',
        atom: index,
        bytes: signatureBytes(index),
        resend: state.sent[index] > 0,
      });
  }
  if (config.slice === 'recovery') {
    const block = blockId(config.world);
    if (!image.final)
      result.push(
        write(
          state,
          'finalIntent',
          (next) => {
            next.final = block;
            next.intent = block;
          },
          { block, certificate: `verified-FinalProof-${config.world}` },
        ),
      );
    if (image.intent && (!image.complete || config.mutation === 'recovery-reapply'))
      result.push(
        write(
          state,
          'apply',
          (next) => {
            next.state = next.intent;
            next.receipt = next.intent;
            next.complete = next.intent;
            next.applied = next.intent;
          },
          { block: image.intent },
        ),
      );
    if (
      (image.complete || (config.mutation === 'publish-before-commit' && image.intent)) &&
      !state.published
    )
      result.push({ type: 'PublishApplied', block: image.complete || image.intent });
  }
  return result;
}
export function transition(state, action, config) {
  // Reject a caller-invented action: traces must use genuinely enabled edges.
  const enabled = actions(state, config).find(
    (candidate) => JSON.stringify(candidate) === JSON.stringify(action),
  );
  if (!enabled) throw new Error(`Disabled action: ${JSON.stringify(action)}`);
  const next = clone(state);
  switch (action.type) {
    case 'BeginWrite':
      next.pending = { ...clone(action), flushed: false };
      break;
    case 'FlushCommit':
      next.disk = clone(next.pending.image);
      next.pending.flushed = true;
      if (next.pending.kind === 'apply') next.effects += 1;
      break;
    case 'ReceiveAck':
      next.local = clone(next.disk);
      next.required = clone(next.disk);
      next.pending = null;
      break;
    case 'Sign':
      next.signed |= bit(action.atom);
      next.cache |= bit(action.atom);
      break;
    case 'Send':
      next.sent[action.atom] += 1;
      break;
    case 'Crash':
      next.mode = 'crashed';
      next.pending = null;
      next.cache = 0;
      next.local = null;
      next.crashes += 1;
      break;
    case 'Restart':
      next.local = clone(next.disk);
      next.mode = 'recovering';
      if (config.mutation === 'restart-clear-journal') {
        next.disk.journal = Array(4).fill(0);
        next.disk.justify = [-1, -1];
        next.local = clone(next.disk);
      }
      if (config.mutation === 'restart-clear-lock') {
        next.disk.lock = 0;
        next.local = clone(next.disk);
      }
      if (config.mutation === 'restart-clear-exit') {
        next.disk.exit = next.disk.floor;
        next.disk.exitJournal = 0;
        next.local = clone(next.disk);
      }
      break;
    case 'VerifyHistory':
      next.mode = !next.knownHazard && validLocalImage(next.local, config) ? 'verified' : 'halted';
      break;
    case 'Enable':
      next.mode = next.knownHazard ? 'halted' : 'ready';
      break;
    case 'ObserveHazard':
      next.knownHazard = action.hazard;
      next.mode = 'halted';
      break;
    case 'PublishApplied':
      next.published = action.block;
      break;
    case 'HiddenRollback':
      next.disk = emptyImage();
      next.rollbackUsed = true;
      break;
    case 'HiddenClone': {
      const other = contains(next.signed, 0) ? 1 : 0;
      next.signed |= bit(other);
      next.cloneUsed = true;
      break;
    }
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
  return next;
}
export const stateKey = (state) => JSON.stringify(state);
export function select(state, config, match) {
  const action = actions(state, config).find((candidate) =>
    Object.entries(match).every(([name, value]) => candidate[name] === value),
  );
  if (!action) throw new Error(`No enabled edge matching ${JSON.stringify(match)}`);
  return action;
}
