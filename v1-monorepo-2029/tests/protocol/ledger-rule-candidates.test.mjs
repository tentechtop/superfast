import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  inventoryPaths,
  validateLedgerRuleInventories,
} from '../../scripts/check-ledger-rule-candidates.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const documents = () =>
  inventoryPaths.map((path) => JSON.parse(readFileSync(resolve(root, path), 'utf8')));

test('valid candidate inventories stay unready and cannot authorize business implementation', () => {
  const report = validateLedgerRuleInventories(root, documents());
  assert.equal(report.result, 'passed');
  assert.equal(report.ready, false);
  assert.equal(report.businessImplementationAllowed, false);
  assert.deepEqual(
    report.domains.map((row) => row.domain),
    ['F3', 'F4', 'F5'],
  );
  for (const row of report.domains) assert(row.acceptancePending > 0 && row.blockingItems > 0);
});

test('candidate status cannot be turned into wire, runtime or review approval', async (t) => {
  const mutations = [
    [
      'frozen',
      (d) => {
        d[0].status = 'frozen';
      },
    ],
    [
      'wire',
      (d) => {
        d[0].schemaStatus = 'wire';
      },
    ],
    [
      'forged-review',
      (d) => {
        d[0].acceptance[0].result = 'passed';
      },
    ],
    [
      'authority-field',
      (d) => {
        d[0].ready = true;
      },
    ],
  ];
  for (const [name, mutate] of mutations)
    await t.test(name, () => {
      const d = documents();
      mutate(d);
      assert.throws(() => validateLedgerRuleInventories(root, d));
    });
});

test('all domains and state references must exist without duplicate or foreign identifiers', async (t) => {
  const mutations = [
    [
      'missing-domain',
      (d) => {
        d.pop();
      },
    ],
    [
      'duplicate-domain',
      (d) => {
        d[1] = structuredClone(d[0]);
      },
    ],
    [
      'duplicate-id',
      (d) => {
        d[0].transitions[0].id = d[0].states[0].id;
      },
    ],
    [
      'foreign-id',
      (d) => {
        d[0].states[0].id = 'F4-FOREIGN';
      },
    ],
    [
      'unknown-state',
      (d) => {
        d[0].transitions[0].to = ['F3-NONEXISTENT'];
      },
    ],
  ];
  for (const [name, mutate] of mutations)
    await t.test(name, () => {
      const d = documents();
      mutate(d);
      assert.throws(() => validateLedgerRuleInventories(root, d));
    });
});

test('uncertain evidence and parameter values remain explicit rather than empty or floating defaults', async (t) => {
  const mutations = [
    [
      'missing-blockers',
      (d) => {
        d[0].openItems = [];
      },
    ],
    [
      'unblocked',
      (d) => {
        d[0].openItems[0].blocking = false;
      },
    ],
    [
      'empty-evidence',
      (d) => {
        d[0].acceptance[0].requiredEvidence = [];
      },
    ],
    [
      'number-default',
      (d) => {
        d[0].parameters[0].default = 0.1;
      },
    ],
    [
      'missing-failure',
      (d) => {
        d[0].transitions[0].failures = [];
      },
    ],
    [
      'false-confirmation',
      (d) => {
        d[0].invariants[0].authority = 'model_passed';
      },
    ],
  ];
  for (const [name, mutate] of mutations)
    await t.test(name, () => {
      const d = documents();
      mutate(d);
      assert.throws(() => validateLedgerRuleInventories(root, d));
    });
});

test('references stay inside the checkout and cannot substitute an external protocol', async (t) => {
  for (const domainIndex of [0, 2]) {
    await t.test(`wrong-local-domain-${domainIndex}`, () => {
      const d = documents();
      d[domainIndex].specPath = d[1].specPath;
      assert.throws(() => validateLedgerRuleInventories(root, d), /Wrong domain specification/);
    });
  }
  for (const path of [
    '../sol/AGENTS.md',
    'F:/workSpace2029/sol/AGENTS.md',
    'https://example.com/protocol',
    'docs/progress',
  ]) {
    await t.test(path, () => {
      const d = documents();
      d[0].specPath = path;
      assert.throws(() => validateLedgerRuleInventories(root, d));
    });
  }
});

test('inventories expose unresolved cross-domain work and reject self or duplicate links', async (t) => {
  const mutations = [
    [
      'missing-links',
      (d) => {
        d[0].crossDomain = [];
      },
    ],
    [
      'self-link',
      (d) => {
        d[0].crossDomain[0].domain = d[0].domain;
      },
    ],
    [
      'duplicate-link',
      (d) => {
        d[0].crossDomain.push(structuredClone(d[0].crossDomain[0]));
      },
    ],
  ];
  for (const [name, mutate] of mutations)
    await t.test(name, () => {
      const d = documents();
      mutate(d);
      assert.throws(() => validateLedgerRuleInventories(root, d));
    });
});
