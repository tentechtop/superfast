// Independent finite timing analysis. No old consensus model, signer, network,
// ledger or production node is imported. Given bounds are not measurements.
export const MODEL_VERSION = '0.1.0';

const MAX_INPUT = (1n << 256n) - 1n;
const MAX_MEMBERS = 4096;
const MAX_DISCLOSURES = 128;
const STAGES = Object.freeze([
  'tcEntry',
  'statusReturn',
  'proposeToVoter',
  'vote1Return',
  'qc1ToVoter',
  'vote2Return',
  'decideToVoter',
]);
const PREMISES = Object.freeze({
  tc: 'authenticated_tc_assumed',
  leader: 'honest_stable_window_assumed',
  reports: 'responsive_status_contents_valid_assumed',
  voteSafety: 'safe1_admissible_for_responsive_votes_assumed',
});
const ERROR_CODES = new Set([
  'HOST_SHAPE',
  'RESOURCE_LIMIT',
  'MEMBERS',
  'ID',
  'INTEGER',
  'WEIGHT',
  'TIMING',
  'DUPLICATE_MEMBER',
  'UNKNOWN_MEMBER',
  'DUPLICATE_SUBSET',
  'BYZANTINE_RESPONSIVE',
  'FAULT_BOUND',
  'LEADER',
  'LOCAL_SET',
  'ENTRY_BOUND',
  'PREMISE',
  'DISCLOSURE',
  'INTERNAL',
]);

export class WindowAnalysisError extends Error {
  constructor(code) {
    const safeCode = ERROR_CODES.has(code) ? code : 'INTERNAL';
    super(`pacemaker-window: ${safeCode}`);
    this.name = 'WindowAnalysisError';
    Object.defineProperty(this, 'code', { value: safeCode, enumerable: true });
    Object.freeze(this);
  }
}

function refuse(code) {
  throw new WindowAnalysisError(code);
}

// Inspect own data descriptors without invoking accessors. Host inspection
// failures are sanitized; there is no configurable clock/verifier/callback.
function record(value, names) {
  try {
    if (value === null || typeof value !== 'object') refuse('HOST_SHAPE');
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) refuse('HOST_SHAPE');
    const keys = Reflect.ownKeys(value);
    if (
      keys.length !== names.length ||
      keys.some((key) => typeof key !== 'string' || !names.includes(key))
    ) {
      refuse('HOST_SHAPE');
    }
    const out = Object.create(null);
    for (const name of names) {
      const descriptor = Object.getOwnPropertyDescriptor(value, name);
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable)
        refuse('HOST_SHAPE');
      out[name] = descriptor.value;
    }
    return out;
  } catch {
    refuse('HOST_SHAPE');
  }
}

function array(value, cap) {
  try {
    if (!Array.isArray(value)) refuse('HOST_SHAPE');
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Array.prototype && prototype !== null) refuse('HOST_SHAPE');
    const length = Object.getOwnPropertyDescriptor(value, 'length');
    if (
      !length ||
      !Object.hasOwn(length, 'value') ||
      !Number.isSafeInteger(length.value) ||
      length.value < 0
    ) {
      refuse('HOST_SHAPE');
    }
    if (length.value > cap) refuse('RESOURCE_LIMIT');
    const keys = Reflect.ownKeys(value);
    if (keys.length !== length.value + 1 || keys.some((key) => typeof key !== 'string'))
      refuse('HOST_SHAPE');
    const out = [];
    for (let index = 0; index < length.value; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable)
        refuse('HOST_SHAPE');
      out.push(descriptor.value);
    }
    return out;
  } catch (error) {
    if (error instanceof WindowAnalysisError && error.code === 'RESOURCE_LIMIT') throw error;
    refuse('HOST_SHAPE');
  }
}

function id(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) refuse('ID');
  return value;
}
function integer(value, signed = false) {
  if (
    typeof value !== 'string' ||
    value.length > 79 ||
    !(signed ? /^(0|[1-9][0-9]*|-[1-9][0-9]*)$/ : /^(0|[1-9][0-9]*)$/).test(value)
  ) {
    refuse('INTEGER');
  }
  const number = BigInt(value);
  if ((number < 0n ? -number : number) > MAX_INPUT) refuse('INTEGER');
  return number;
}
function positive(value, code) {
  const number = integer(value);
  if (number === 0n) refuse(code);
  return number;
}
function sorted(values) {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
function max(values) {
  return values.reduce((largest, n) => (n > largest ? n : largest), 0n);
}
function sumWeight(ids, members) {
  return ids.reduce((sum, name) => sum + members.get(name), 0n);
}
function strictQuorum(weight, total) {
  return 3n * weight > 2n * total;
}
function freeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function parse(input) {
  const host = record(input, [
    'members',
    'byzantine',
    'responsiveHonest',
    'leader',
    'responsiveLocals',
    'stages',
    'premises',
    'disclosures',
  ]);
  const memberInput = array(host.members, MAX_MEMBERS);
  if (memberInput.length === 0) refuse('MEMBERS');
  const members = new Map();
  for (const value of memberInput) {
    const row = record(value, ['id', 'weight']);
    const name = id(row.id);
    const weight = positive(row.weight, 'WEIGHT');
    if (members.has(name)) refuse('DUPLICATE_MEMBER');
    members.set(name, weight);
  }
  function subset(value) {
    const seen = new Set();
    for (const item of array(value, MAX_MEMBERS)) {
      const name = id(item);
      if (!members.has(name)) refuse('UNKNOWN_MEMBER');
      if (seen.has(name)) refuse('DUPLICATE_SUBSET');
      seen.add(name);
    }
    return sorted(seen);
  }
  const byzantine = subset(host.byzantine);
  const responsive = subset(host.responsiveHonest);
  const faultyIDs = new Set(byzantine);
  if (responsive.some((name) => faultyIDs.has(name))) refuse('BYZANTINE_RESPONSIVE');
  const total = sumWeight([...members.keys()], members);
  const faulty = sumWeight(byzantine, members);
  if (3n * faulty >= total) refuse('FAULT_BOUND');
  const leaderHost = record(host.leader, ['id', 'budget', 'epsilon', 'entryAge']);
  const leaderID = id(leaderHost.id);
  if (!members.has(leaderID) || faultyIDs.has(leaderID) || !responsive.includes(leaderID))
    refuse('LEADER');
  const leader = {
    id: leaderID,
    budget: positive(leaderHost.budget, 'TIMING'),
    epsilon: positive(leaderHost.epsilon, 'TIMING'),
    entryAge: integer(leaderHost.entryAge),
  };
  const stageHost = record(host.stages, STAGES);
  const stages = Object.create(null);
  for (const name of STAGES) {
    const components = record(stageHost[name], ['transport', 'verify', 'persist', 'process']);
    const bound = {
      transport: integer(components.transport),
      verify: integer(components.verify),
      persist: integer(components.persist),
      process: integer(components.process),
    };
    bound.effectiveDelta = bound.transport + bound.verify + bound.persist + bound.process;
    stages[name] = bound;
  }
  const locals = new Map();
  const expectedLocals = new Set(responsive.filter((name) => name !== leaderID));
  for (const value of array(host.responsiveLocals, MAX_MEMBERS)) {
    const row = record(value, ['id', 'budget', 'epsilon', 'entryOffset']);
    const name = id(row.id);
    if (!expectedLocals.has(name) || locals.has(name)) refuse('LOCAL_SET');
    const local = {
      id: name,
      budget: positive(row.budget, 'TIMING'),
      epsilon: positive(row.epsilon, 'TIMING'),
      entryOffset: integer(row.entryOffset, true),
    };
    if (local.entryOffset > stages.tcEntry.effectiveDelta) refuse('ENTRY_BOUND');
    locals.set(name, local);
  }
  if (locals.size !== expectedLocals.size) refuse('LOCAL_SET');
  const premises = record(host.premises, Object.keys(PREMISES));
  for (const [name, expected] of Object.entries(PREMISES))
    if (premises[name] !== expected) refuse('PREMISE');
  const disclosures = [];
  for (const value of array(host.disclosures, MAX_DISCLOSURES)) {
    const row = record(value, ['kind', 'memberID', 'atOffset']);
    const memberID = id(row.memberID);
    if (!members.has(memberID)) refuse('UNKNOWN_MEMBER');
    if (row.kind !== 'qc1_disclosure' && row.kind !== 'honest_recovery') refuse('DISCLOSURE');
    if (
      row.kind === 'honest_recovery' &&
      (faultyIDs.has(memberID) || responsive.includes(memberID))
    )
      refuse('DISCLOSURE');
    disclosures.push({ kind: row.kind, memberID, atOffset: integer(row.atOffset) });
  }
  return { members, byzantine, responsive, total, faulty, leader, locals, stages, disclosures };
}

function analyse(config) {
  const { members, byzantine, responsive, total, faulty, leader, locals, stages } = config;
  const responsiveWeight = sumWeight(responsive, members);
  const responsiveQuorum = strictQuorum(responsiveWeight, total);
  const slowGate = 2n * leader.budget + leader.epsilon;
  const timeout = 6n * leader.budget + 3n * leader.epsilon;
  const leaderDeadline = timeout - leader.entryAge;
  const vote1Sign = slowGate + stages.proposeToVoter.effectiveDelta;
  const qc1 = vote1Sign + stages.vote1Return.effectiveDelta;
  const vote2Sign = qc1 + stages.qc1ToVoter.effectiveDelta;
  const qc2 = vote2Sign + stages.vote2Return.effectiveDelta;
  const decide = qc2 + stages.decideToVoter.effectiveDelta;
  const localRows = responsive.map((name) => {
    const local =
      name === leader.id
        ? {
            id: name,
            budget: leader.budget,
            epsilon: leader.epsilon,
            entryOffset: -leader.entryAge,
          }
        : locals.get(name);
    const localTimeout = 6n * local.budget + 3n * local.epsilon;
    const deadline = local.entryOffset + localTimeout;
    const status = name === leader.id ? 0n : local.entryOffset + stages.statusReturn.effectiveDelta;
    return {
      id: name,
      weight: members.get(name),
      budget: local.budget,
      epsilon: local.epsilon,
      entryOffset: local.entryOffset,
      timeoutDuration: localTimeout,
      deadline,
      statusUpperBound: status,
      statusEmissionConservativeUpper: status,
      vote1SignUpperBound: vote1Sign,
      vote2SignUpperBound: vote2Sign,
      decideUpperBound: decide,
      entryBeforeProposal: local.entryOffset < slowGate,
      statusBeforeSlowGate: status < slowGate,
      statusEmissionBeforeDeadline: status < deadline,
      vote1BeforeDeadline: vote1Sign < deadline,
      vote2BeforeDeadline: vote2Sign < deadline,
      decideCouldArriveAtOrAfterDeadline: decide >= deadline,
    };
  });
  const timelyVote1 = localRows
    .filter((row) => row.entryBeforeProposal && row.vote1BeforeDeadline)
    .map((row) => row.id);
  const timelyVote2 = localRows
    .filter((row) => row.entryBeforeProposal && row.vote2BeforeDeadline)
    .map((row) => row.id);
  const timelyVote1Weight = sumWeight(timelyVote1, members);
  const timelyVote2Weight = sumWeight(timelyVote2, members);
  const allReports = localRows.every((row) => row.statusBeforeSlowGate);
  const allEmissions = localRows.every((row) => row.statusEmissionBeforeDeadline);
  const allEntered = localRows.every((row) => row.entryBeforeProposal);
  const allVote1 = localRows.every((row) => row.vote1BeforeDeadline);
  const allVote2 = localRows.every((row) => row.vote2BeforeDeadline);
  const leaderQC2BeforeDeadline = qc2 < leaderDeadline;
  const commonBudgets = localRows.every(
    (row) => row.budget === leader.budget && row.epsilon === leader.epsilon,
  );
  const dominates =
    leader.budget >= max(STAGES.slice(0, 6).map((name) => stages[name].effectiveDelta));
  const commonPremises =
    responsiveQuorum &&
    commonBudgets &&
    dominates &&
    leader.entryAge === 0n &&
    localRows.filter((row) => row.id !== leader.id).every((row) => row.entryOffset >= 0n);
  const statusReturn = max(localRows.map((row) => row.statusUpperBound));
  const event = (name, atOffset, nature = 'upper_bound') => ({
    name,
    atOffset: atOffset.toString(),
    nature,
  });
  const events = [
    event('TC_BROADCAST', 0n, 'given_origin'),
    event('RESPONSIVE_ENTRY_BOUND', stages.tcEntry.effectiveDelta),
    event('STATUS_RETURN_BOUND', statusReturn),
    event('SLOW_GATE', slowGate, 'timer_bound'),
    event('PROPOSE_BROADCAST', slowGate, 'conditional_on_model_premises'),
    event('VOTE1_SIGN_BOUND', vote1Sign),
    event('VOTE1_RETURN_BOUND', qc1),
    event('QC1_BROADCAST_BOUND', qc1),
    event('VOTE2_SIGN_BOUND', vote2Sign),
    event('VOTE2_RETURN_BOUND', qc2),
    event('QC2_FORMATION_BOUND', qc2),
    event('DECIDE_RETURN_BOUND', decide),
  ];
  const stringValues = (row) =>
    Object.fromEntries(
      Object.entries(row).map(([name, value]) => [
        name,
        typeof value === 'bigint' ? value.toString() : value,
      ]),
    );
  const faultyIDs = new Set(byzantine);
  return freeze({
    version: MODEL_VERSION,
    meaning: 'finite_pacemaker_window_analysis',
    authority: 'none',
    weights: {
      total: total.toString(),
      byzantine: faulty.toString(),
      responsiveHonest: responsiveWeight.toString(),
      offlineHonest: (total - faulty - responsiveWeight).toString(),
      strictFaultBound: true,
      strictResponsiveQuorum: responsiveQuorum,
      allHonestResponsive: total - faulty === responsiveWeight,
    },
    leader: {
      id: leader.id,
      budget: leader.budget.toString(),
      epsilon: leader.epsilon.toString(),
      entryAge: leader.entryAge.toString(),
      entryOffset: (-leader.entryAge).toString(),
      slowGate: slowGate.toString(),
      timeoutDuration: timeout.toString(),
      deadline: leaderDeadline.toString(),
      qc2UpperBound: qc2.toString(),
      qc2BeforeDeadline: leaderQC2BeforeDeadline,
    },
    stages: Object.fromEntries(STAGES.map((name) => [name, stringValues(stages[name])])),
    events,
    responsive: localRows.map(stringValues),
    timelyWeights: {
      vote1IDs: timelyVote1,
      vote2IDs: timelyVote2,
      vote1Weight: timelyVote1Weight.toString(),
      vote2Weight: timelyVote2Weight.toString(),
      vote1StrictQuorum: strictQuorum(timelyVote1Weight, total),
      vote2StrictQuorum: strictQuorum(timelyVote2Weight, total),
    },
    window: {
      responsiveQuorum,
      allResponsiveReportsByGate: allReports,
      allResponsiveStatusEmissionTimely: allEmissions,
      allResponsiveEnteredBeforeProposal: allEntered,
      allResponsiveVote1Timely: allVote1,
      allResponsiveVote2Timely: allVote2,
      leaderQC2BeforeDeadline,
      commonBudgets,
      commonBudgetDominatesEffectiveDelta: dominates,
      commonSufficientPremises: commonPremises,
      timingSufficient:
        responsiveQuorum &&
        allReports &&
        allEmissions &&
        allEntered &&
        allVote1 &&
        allVote2 &&
        leaderQC2BeforeDeadline,
      decideRequiredBeforeTimeout: false,
      protocolLivenessProved: false,
      authenticationVerified: false,
      lateProofsRejectedByAnalysis: false,
    },
    disclosures: config.disclosures.map((row) => ({
      kind: row.kind,
      memberID: row.memberID,
      atOffset: row.atOffset.toString(),
      source: faultyIDs.has(row.memberID)
        ? 'byzantine'
        : responsive.includes(row.memberID)
          ? 'responsive_honest'
          : 'offline_honest',
      notBeforeSlowGate: row.atOffset >= slowGate,
      notBeforeQC2Bound: row.atOffset >= qc2,
      creditedToResponsiveWeight: false,
      certificateVerified: false,
      effectOnSafe1Analysed: false,
    })),
    limits: {
      modelOnly: true,
      inputsAreMeasured: false,
      fullSetAuthenticated: false,
      tcStatusSignaturesVerified: false,
      safe1Evaluated: false,
      allHonestLockReportsGuaranteed: false,
      hiddenQCAbsenceProved: false,
      lateRecoveryIncludedAutomatically: false,
      budgetGrowthAndGSTDetectionModelled: false,
      clockSkewModelled: false,
      insufficientBoundIsProtocolFailure: false,
      validFinalProofMayBeAcceptedAfterExit: true,
    },
  });
}

export function analyzeWindow(input) {
  try {
    return analyse(parse(input));
  } catch (error) {
    if (error instanceof WindowAnalysisError) throw error;
    refuse('INTERNAL');
  }
}
