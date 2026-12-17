const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, rmSync, symlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, basename, dirname } = require('node:path');
const { createHash } = require('node:crypto');
const { test } = require('node:test');

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'superfast-freeze-test-'));
  t.after(() => {
    assert.equal(dirname(resolve(root)).toLowerCase(), resolve(tmpdir()).toLowerCase());
    assert.ok(basename(root).startsWith('superfast-freeze-test-'));
    rmSync(root, { recursive: true, force: true });
  });
  writeFileSync(join(root, 'spec.md'), 'model candidate\n');
  writeFileSync(join(root, 'report.md'), 'Test fixture: not real review evidence.\n');
  const digest = createHash('sha256').update('model candidate\n').digest('hex');
  const manifest = {
    schemaVersion: 1,
    packageId: 'M0.04',
    status: 'in_progress',
    domains: Array.from({ length: 8 }, (_, i) => ({
      id: `F${i + 1}`,
      status: 'planned',
      dependsOn: i === 0 ? [] : [`F${i}`],
      integrationRequired: [],
      artifacts:
        i === 0 ? [{ path: 'spec.md', version: '0.1', status: 'draft', sha256: digest }] : [],
      modelCheck: { result: 'not_run', report: null },
      professionalReview: { result: 'not_run', report: null, reviewer: null },
      openItems: [`F${i + 1}-01`],
    })),
    openItems: Array.from({ length: 8 }, (_, i) => ({
      id: `F${i + 1}-01`,
      domain: `F${i + 1}`,
      status: 'open',
      blocking: true,
    })),
    checks: Object.fromEntries(
      ['artifactConsistency', 'model', 'crossPlatformVectors', 'professionalReview'].map((key) => [
        key,
        { result: 'not_run', report: null },
      ]),
    ),
  };
  return { root, manifest };
}
const checker = import('../scripts/check-protocol-freeze.mjs');

test('draft is consistent but cannot satisfy readiness; LF and CRLF are equivalent', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  assert.equal(validateFreeze(root, manifest).ready, false);
  writeFileSync(join(root, 'spec.md'), 'model candidate\r\n');
  assert.equal(validateFreeze(root, manifest).result, 'passed');
  manifest.status = 'frozen';
  assert.throws(() => validateFreeze(root, manifest), /pending/);
});

test('changed source invalidates recorded digest', async (t) => {
  const { root, manifest } = fixture(t);
  writeFileSync(join(root, 'spec.md'), 'changed behavior\n');
  const { validateFreeze } = await checker;
  assert.throws(() => validateFreeze(root, manifest), /Artifact drift/);
});

test('reference traversal and absolute Windows paths are rejected', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  for (const path of ['../spec.md', 'C:/outside/spec.md', '/outside/spec.md', 'x\\spec.md']) {
    manifest.domains[0].artifacts[0].path = path;
    assert.throws(() => validateFreeze(root, manifest), /Invalid repository path/);
  }
});

test('frozen domain cannot skip blocking items, models, reviewers or integration', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  const f1 = manifest.domains[0];
  f1.status = 'frozen';
  f1.artifacts[0].status = 'frozen';
  assert.throws(() => validateFreeze(root, manifest), /incomplete evidence/);
  f1.modelCheck = { result: 'passed', report: 'report.md' };
  f1.professionalReview = { result: 'passed', report: 'report.md', reviewer: null };
  assert.throws(() => validateFreeze(root, manifest), /No reviewer/);
  f1.professionalReview.reviewer = 'Fixture reviewer';
  assert.throws(() => validateFreeze(root, manifest), /blocking items/);
  manifest.openItems[0].status = 'closed';
  f1.integrationRequired = ['F2'];
  assert.throws(() => validateFreeze(root, manifest), /unfinished integration/);
});

test('registry rejects missing domain, cyclic dependencies, orphan items and missing reports', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  const missing = structuredClone(manifest);
  missing.domains.pop();
  assert.throws(() => validateFreeze(root, missing), /Require F1-F8/);
  const cycle = structuredClone(manifest);
  cycle.domains[0].dependsOn = ['F8'];
  assert.throws(() => validateFreeze(root, cycle), /Dependency cycle/);
  const orphan = structuredClone(manifest);
  orphan.openItems.push({ id: 'F1-02', domain: 'F1', status: 'open', blocking: true });
  assert.throws(() => validateFreeze(root, orphan), /Unreferenced/);
  manifest.domains[0].modelCheck = { result: 'passed', report: null };
  assert.throws(() => validateFreeze(root, manifest), /no report/);
});

test('even an otherwise complete fixture cannot omit a mandatory package gate', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  manifest.status = 'frozen';
  for (const [index, domain] of manifest.domains.entries()) {
    const path = `spec-${index}.md`;
    writeFileSync(join(root, path), 'model candidate\n');
    domain.status = 'frozen';
    domain.artifacts = [{ ...manifest.domains[0].artifacts[0], path, status: 'frozen' }];
    domain.modelCheck = { result: 'passed', report: 'report.md' };
    domain.professionalReview = { result: 'passed', report: 'report.md', reviewer: 'Fixture only' };
  }
  manifest.openItems.forEach((item) => {
    item.status = 'closed';
  });
  Object.values(manifest.checks).forEach((check) => {
    check.result = 'passed';
    check.report = 'report.md';
  });
  assert.equal(validateFreeze(root, manifest).ready, true); // Structural fixture, no real approval.
  for (const key of Object.keys(manifest.checks)) {
    const incomplete = structuredClone(manifest);
    delete incomplete.checks[key];
    assert.throws(() => validateFreeze(root, incomplete), /Missing required package check/);
  }
});

test('binary and invalid UTF-8 artifacts cannot match a text-normalized registry', async (t) => {
  const { root, manifest } = fixture(t);
  const { validateFreeze } = await checker;
  for (const bytes of [Buffer.from([0]), Buffer.from([0xff])]) {
    writeFileSync(join(root, 'spec.md'), bytes);
    assert.throws(() => validateFreeze(root, manifest), /Not UTF-8/);
  }
});

test('a local junction or symlink cannot redirect a registry reference outside the checkout', async (t) => {
  const { root, manifest } = fixture(t);
  const outside = fixture(t).root;
  const { validateFreeze } = await checker;
  symlinkSync(outside, join(root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
  manifest.domains[0].artifacts[0].path = 'escape/spec.md';
  assert.throws(() => validateFreeze(root, manifest), /escapes checkout/);
});
