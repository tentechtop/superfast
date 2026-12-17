import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { textDigest } from './check-protocol-freeze.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const profiles = [
  ['F6', 'market', 'MC', 'supercore-market-rules.md', 'market-rules.inventory.json'],
  ['F6', 'evm', 'EV', 'superevm-compatibility-rules.md', 'evm-rules.inventory.json'],
  ['F8', 'client', 'CL', 'wallet-admin-agent-rules.md', 'client-rules.inventory.json'],
];
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
function text(value) {
  requireValue(typeof value === 'string' && value.trim(), 'Missing text');
}
function exact(row, keys) {
  requireValue(row && typeof row === 'object' && !Array.isArray(row), 'Expected object');
  requireValue(
    Object.keys(row).length === keys.length && keys.every((k) => Object.hasOwn(row, k)),
    'Unknown/missing fields',
  );
}
function strings(rows) {
  requireValue(Array.isArray(rows) && rows.length > 0, 'Empty/missing list');
  rows.forEach(text);
  requireValue(new Set(rows).size === rows.length, 'Repeated list item');
}

// Material graph/reference/pending facts only; never execute market, wallet or
// governance rules, and never grant approval from the presence of these files.
export function checkExecutionClientCandidates() {
  const ids = new Set();
  const results = [];
  for (const [domain, group, prefix, spec, inventory] of profiles) {
    const path = `docs/protocol-freeze/${inventory}`;
    textDigest(root, path);
    const doc = JSON.parse(readFileSync(resolve(root, path), 'utf8'));
    exact(doc, [
      'format',
      'version',
      'domain',
      'group',
      'status',
      'schemaStatus',
      'specPath',
      'authority',
      'states',
      'transitions',
      'parameters',
      'invariants',
      'acceptance',
      'openItems',
      'crossDomain',
    ]);
    requireValue(
      doc.format === 'superfast.protocol.execution-client-inventory.v1' && doc.version === '0.1.0',
      'Unknown format/version',
    );
    requireValue(
      doc.domain === domain && doc.group === group && doc.status === 'draft',
      'Wrong domain/group or non-draft',
    );
    requireValue(
      doc.schemaStatus === 'inventory_only_not_wire_or_runtime',
      'Inventory is not wire/runtime',
    );
    requireValue(doc.specPath === `docs/protocol-freeze/${spec}`, 'Wrong group specification');
    textDigest(root, doc.specPath);
    strings(doc.authority);
    doc.authority.forEach((p) => textDigest(root, p));
    function rows(key, fields, inspect) {
      requireValue(Array.isArray(doc[key]) && doc[key].length > 0, `Missing ${key}`);
      for (const row of doc[key]) {
        exact(row, fields);
        text(row.id);
        requireValue(
          row.id.startsWith(`${domain}-${prefix}-`) && !ids.has(row.id),
          `Duplicate/foreign ID ${row.id}`,
        );
        ids.add(row.id);
        inspect(row);
      }
    }
    const states = new Set();
    const authority = (row) =>
      requireValue(['confirmed', 'candidate'].includes(row.authority), 'Unknown authority');
    rows('states', ['id', 'meaning'], (r) => {
      text(r.meaning);
      states.add(r.id);
    });
    rows(
      'transitions',
      ['id', 'from', 'to', 'requirements', 'effects', 'failures', 'authority'],
      (r) => {
        for (const key of ['from', 'to', 'requirements', 'effects', 'failures']) strings(r[key]);
        for (const id of [...r.from, ...r.to]) requireValue(states.has(id), 'Unknown state');
        authority(r);
      },
    );
    rows(
      'parameters',
      ['id', 'type', 'requiredAtGenesis', 'default', 'status', 'constraints'],
      (r) => {
        text(r.type);
        requireValue(typeof r.requiredAtGenesis === 'boolean', 'Invalid genesis flag');
        requireValue(r.default === null || typeof r.default === 'string', 'Nontext default');
        if (r.default !== null) text(r.default);
        requireValue(
          ['required', 'unresolved', 'candidate'].includes(r.status),
          'Unknown parameter status',
        );
        strings(r.constraints);
      },
    );
    rows('invariants', ['id', 'rule', 'authority', 'negativeCases'], (r) => {
      text(r.rule);
      authority(r);
      strings(r.negativeCases);
    });
    rows('acceptance', ['id', 'requiredEvidence', 'result'], (r) => {
      strings(r.requiredEvidence);
      requireValue(r.result === 'not_run', 'No business/native/model/professional approval');
    });
    rows('openItems', ['id', 'blocking', 'detail', 'closeWhen'], (r) => {
      requireValue(r.blocking === true, 'Missing blocker');
      text(r.detail);
      text(r.closeWhen);
    });
    requireValue(
      Array.isArray(doc.crossDomain) && doc.crossDomain.length > 0,
      'Missing cross-domain dependencies',
    );
    const cross = new Set();
    for (const row of doc.crossDomain) {
      exact(row, ['domain', 'requirements']);
      requireValue(
        /^F[1-8]$/.test(row.domain) && row.domain !== domain && !cross.has(row.domain),
        'Invalid cross-domain dependency',
      );
      cross.add(row.domain);
      strings(row.requirements);
    }
    results.push({
      domain,
      group,
      states: doc.states.length,
      transitions: doc.transitions.length,
      parameters: doc.parameters.length,
      invariants: doc.invariants.length,
      acceptanceNotRun: doc.acceptance.length,
      blocking: doc.openItems.length,
    });
  }
  return {
    result: 'passed',
    ready: false,
    businessImplementationAllowed: false,
    scope:
      'Concentrated draft material fields, fixed group references and pending graph only; no normative semantics, wire, state execution, model or native/professional approval.',
    groups: results,
  };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    requireValue(process.argv.length === 2, 'Unknown argument');
    console.log(JSON.stringify(checkExecutionClientCandidates(), null, 2));
  } catch (error) {
    console.error(JSON.stringify({ result: 'failed', error: error.message }));
    process.exitCode = 1;
  }
}
