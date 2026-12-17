import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const inventoryPaths = Object.freeze([
  'docs/protocol-freeze/accounts-transactions.inventory.json',
  'docs/protocol-freeze/pos-lifecycle.inventory.json',
  'docs/protocol-freeze/governance-upgrades.inventory.json',
]);
const domains = ['F3', 'F4', 'F5'];
const specPaths = Object.freeze({
  F3: 'docs/protocol-freeze/accounts-transactions-v1.md',
  F4: 'docs/protocol-freeze/pos-lifecycle-v1.md',
  F5: 'docs/protocol-freeze/governance-upgrades-v1.md',
});
function check(condition, message) {
  if (!condition) throw new Error(message);
}
function text(value, label) {
  check(typeof value === 'string' && value.trim().length > 0, `Missing text: ${label}`);
}
function exact(object, keys, label) {
  check(object && typeof object === 'object' && !Array.isArray(object), `Not object: ${label}`);
  check(
    Object.keys(object).length === keys.length && keys.every((key) => Object.hasOwn(object, key)),
    `Unknown/missing fields: ${label}`,
  );
}
function strings(array, label) {
  check(Array.isArray(array) && array.length > 0, `Empty/missing list: ${label}`);
  array.forEach((value) => text(value, label));
  check(new Set(array).size === array.length, `Duplicate list item: ${label}`);
}
function localFile(root, path) {
  text(path, 'local path');
  check(
    !isAbsolute(path) &&
      !path.includes('\\') &&
      !/^[A-Za-z]:/.test(path) &&
      path.split('/').every((part) => part && part !== '.' && part !== '..'),
    `Invalid repository path: ${path}`,
  );
  const absolute = realpathSync(resolve(root, path));
  const inside = relative(realpathSync(root), absolute);
  check(
    inside && !inside.startsWith('..') && !isAbsolute(inside) && statSync(absolute).isFile(),
    `Reference escapes checkout or is not file: ${path}`,
  );
  return absolute;
}

// This inventory gate validates material references and explicit pending work.
// It cannot interpret normative prose, execute transitions, or authorize money.
export function validateLedgerRuleInventories(root, documents) {
  check(Array.isArray(documents) && documents.length === 3, 'Require exactly F3/F4/F5 inventories');
  const seenDomains = new Set();
  const ids = new Set();
  const summaries = [];
  for (const doc of documents) {
    exact(
      doc,
      [
        'format',
        'version',
        'domain',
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
      ],
      'inventory',
    );
    check(doc.format === 'superfast.protocol.ledger-rule-inventory.v1', 'Unknown inventory format');
    check(doc.version === '0.1.0', 'Unsupported inventory version');
    check(domains.includes(doc.domain) && !seenDomains.has(doc.domain), 'Duplicate/unknown domain');
    seenDomains.add(doc.domain);
    check(doc.status === 'draft', 'Inventory cannot freeze a protocol');
    check(
      doc.schemaStatus === 'inventory_only_not_wire_or_runtime',
      'Inventory is not wire/runtime',
    );
    check(doc.specPath === specPaths[doc.domain], `Wrong domain specification: ${doc.domain}`);
    localFile(root, doc.specPath);
    strings(doc.authority, 'authority');
    doc.authority.forEach((path) => localFile(root, path));
    const rows = (key, fields, inspect) => {
      check(Array.isArray(doc[key]) && doc[key].length > 0, `Empty/missing ${doc.domain}.${key}`);
      for (const row of doc[key]) {
        exact(row, fields, key);
        text(row.id, `${key}.id`);
        check(
          row.id.startsWith(`${doc.domain}-`) && !ids.has(row.id),
          `Duplicate/foreign ID: ${row.id}`,
        );
        ids.add(row.id);
        inspect(row);
      }
    };
    const authority = (row) =>
      check(['confirmed', 'candidate'].includes(row.authority), `Unknown authority: ${row.id}`);
    const states = new Set();
    rows('states', ['id', 'meaning'], (row) => {
      text(row.meaning, row.id);
      states.add(row.id);
    });
    rows(
      'transitions',
      ['id', 'from', 'to', 'requirements', 'effects', 'failures', 'authority'],
      (row) => {
        strings(row.from, row.id);
        strings(row.to, row.id);
        for (const id of [...row.from, ...row.to]) check(states.has(id), `Unknown state: ${id}`);
        for (const key of ['requirements', 'effects', 'failures'])
          strings(row[key], `${row.id}.${key}`);
        authority(row);
      },
    );
    rows(
      'parameters',
      ['id', 'type', 'requiredAtGenesis', 'default', 'status', 'constraints'],
      (row) => {
        text(row.type, row.id);
        check(typeof row.requiredAtGenesis === 'boolean', `Invalid genesis flag: ${row.id}`);
        check(
          row.default === null || typeof row.default === 'string',
          `Default must be string or null: ${row.id}`,
        );
        if (row.default !== null) text(row.default, row.id);
        check(
          ['required', 'unresolved', 'candidate'].includes(row.status),
          `Invalid parameter status: ${row.id}`,
        );
        strings(row.constraints, row.id);
      },
    );
    rows('invariants', ['id', 'rule', 'authority', 'negativeCases'], (row) => {
      text(row.rule, row.id);
      authority(row);
      strings(row.negativeCases, row.id);
    });
    rows('acceptance', ['id', 'requiredEvidence', 'result'], (row) => {
      strings(row.requiredEvidence, row.id);
      check(row.result === 'not_run', `No business/model/native/professional approval: ${row.id}`);
    });
    rows('openItems', ['id', 'blocking', 'detail', 'closeWhen'], (row) => {
      check(row.blocking === true, `Missing blocking gate: ${row.id}`);
      text(row.detail, row.id);
      text(row.closeWhen, row.id);
    });
    check(
      Array.isArray(doc.crossDomain) && doc.crossDomain.length > 0,
      'Missing cross-domain constraints',
    );
    const cross = new Set();
    for (const row of doc.crossDomain) {
      exact(row, ['domain', 'requirements'], 'crossDomain');
      check(
        /^F[1-8]$/.test(row.domain) && row.domain !== doc.domain && !cross.has(row.domain),
        'Invalid cross-domain reference',
      );
      cross.add(row.domain);
      strings(row.requirements, row.domain);
    }
    summaries.push({
      domain: doc.domain,
      states: doc.states.length,
      transitions: doc.transitions.length,
      parameters: doc.parameters.length,
      invariants: doc.invariants.length,
      acceptancePending: doc.acceptance.length,
      blockingItems: doc.openItems.length,
    });
  }
  return {
    result: 'passed',
    ready: false,
    businessImplementationAllowed: false,
    scope:
      'Inventory structure, local references, named transition graph and explicit not_run/blocking fields only; prose semantics, wire bytes, models, native funds and professional reviews are not tested.',
    domains: summaries,
  };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    check(process.argv.length === 2, 'Unknown argument');
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const documents = inventoryPaths.map((path) =>
      JSON.parse(readFileSync(localFile(root, path), 'utf8')),
    );
    console.log(JSON.stringify(validateLedgerRuleInventories(root, documents), null, 2));
  } catch (error) {
    console.error(JSON.stringify({ result: 'failed', error: error.message }));
    process.exitCode = 1;
  }
}
