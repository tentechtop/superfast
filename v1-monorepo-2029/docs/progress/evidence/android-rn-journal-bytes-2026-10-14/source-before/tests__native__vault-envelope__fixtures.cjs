// Public local ciphertext structures only; no cryptography or key access.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const fixturePath = path.join(root, 'tests/vectors/wallet/vault-envelope-v0.1.json');
function read(p) {
  const b = fs.readFileSync(p);
  assert.ok(b.length <= 1024 * 1024);
  return JSON.parse(b);
}
const facts = read(fixturePath);
assert.equal(facts.format, 'superfast.f8.vault-envelope-vectors.v1');
assert.equal(facts.publicTestDataOnly, true);
assert.equal(facts.productionProfileChoice, null);
assert.deepEqual(
  [facts.authenticated, facts.secretsAvailable, facts.fundsAuthorized],
  [false, false, false],
);
assert.equal(facts.cases.length, 47);
const string = (s) => {
  assert.ok(typeof s === 'string' && /^[A-Za-z0-9_-]*$/.test(s));
  return JSON.stringify(s);
};
const hex = (s, bytes) => {
  assert.ok(typeof s === 'string' && /^[0-9a-f]*$/.test(s) && s.length % 2 === 0);
  if (bytes !== undefined) assert.equal(s.length, bytes * 2);
  return JSON.stringify(s);
};
const integer = (n, cap) => {
  assert.ok(Number.isSafeInteger(n) && n >= 0 && n <= cap);
  return String(n);
};
const budget = (n) => {
  assert.ok(Number.isSafeInteger(n) && (n >= 0 || n === -1));
  return n === -1 ? '(size_t)-1' : '(size_t)' + n;
};
const metadata = (m) =>
  '{' +
  [
    integer(m.containerVersion, 65535),
    integer(m.localAEADSuite, 65535),
    hex(m.walletIDHex, 16),
    hex(m.profileDigestHex, 32),
    'UINT32_C(' + integer(m.accountIndex, 4294967295) + ')',
    hex(m.publicKeyHex, 65),
    hex(m.addressHex, 20),
    hex(m.nonceHex, 12),
    hex(m.ciphertextAndTagHex),
  ].join(', ') +
  '}';
const args = process.argv.slice(2);
if (args[0] === '--header' && args.length === 2) {
  const declarations = [],
    rows = [],
    ids = new Set();
  for (const [i, c] of facts.cases.entries()) {
    assert.equal(c.publicTestDataOnly, true);
    assert.ok(!ids.has(c.id));
    ids.add(c.id);
    assert.ok(c.mode === 'encode' || c.mode === 'decode');
    let input = 'NULL',
      fields = 'NULL';
    if (c.metadata) {
      declarations.push(
        'static const vault_metadata_vector metadata_' + i + ' = ' + metadata(c.metadata) + ';',
      );
      input = '&metadata_' + i;
    }
    if (c.expectedFields) {
      const f = c.expectedFields;
      assert.equal(f.formatParsed, true);
      assert.deepEqual(
        [f.authenticated, f.secretsAvailable, f.fundsAuthorized],
        [false, false, false],
      );
      assert.equal(f.meaning, 'unverified_ciphertext');
      declarations.push(
        'static const vault_fields_vector fields_' +
          i +
          ' = {' +
          metadata(f) +
          ', ' +
          integer(f.ciphertextLength, 4112) +
          ', "unverified_ciphertext", 1, 0, 0, 0};',
      );
      fields = '&fields_' + i;
    }
    assert.ok(/^[A-Z_]+$/.test(c.expectedCode));
    rows.push(
      '{' +
        [
          string(c.id),
          string(c.mode),
          budget(c.limits.maxBlobBytes),
          budget(c.limits.maxCiphertextBytes),
          input,
          c.rawHex === undefined ? 'NULL' : hex(c.rawHex),
          JSON.stringify(c.expectedCode),
          c.expectedBlobHex === null ? 'NULL' : hex(c.expectedBlobHex),
          c.expectedAADHex === null ? 'NULL' : hex(c.expectedAADHex, 165),
          fields,
        ].join(', ') +
        '}',
    );
  }
  const output = [
    '/* Generated from independent PUBLIC_TEST synthetic ciphertext facts. */',
    '#ifndef VAULT_VECTORS_H',
    '#define VAULT_VECTORS_H',
    '#include <stdint.h>',
    '#include <stddef.h>',
    'typedef struct { uint16_t container_version, local_aead_suite; const char *wallet_id_hex, *profile_digest_hex; uint32_t account_index; const char *public_key_hex, *address_hex, *nonce_hex, *ciphertext_hex; } vault_metadata_vector;',
    'typedef struct { vault_metadata_vector metadata; size_t ciphertext_length; const char *meaning; int format_parsed, authenticated, secrets_available, funds_authorized; } vault_fields_vector;',
    'typedef struct { const char *id, *mode; size_t max_blob_bytes, max_ciphertext_bytes; const vault_metadata_vector *metadata; const char *raw_hex, *expected_code, *expected_blob_hex, *expected_aad_hex; const vault_fields_vector *expected_fields; } vault_vector;',
    ...declarations,
    '#define VAULT_VECTOR_COUNT 47',
    'static const vault_vector vault_vectors[VAULT_VECTOR_COUNT] = {',
    rows.join(',\n'),
    '};',
    '#endif',
    '',
  ].join('\n');
  fs.writeFileSync(args[1], output, { flag: 'wx' });
  console.log(
    JSON.stringify({
      result: 'passed',
      headerCases: 47,
      nativeUnsignedBudgetAdjustment:
        'Two negative reference budgets become native size_t MAX; same configuration refusal, not native negative integers',
      fundsAuthorized: false,
    }),
  );
} else if (args[0] === '--check' && args.length === 2) {
  const b = fs.readFileSync(args[1]);
  assert.ok(b.length <= 1024 * 1024);
  const rows = b
    .toString('utf8')
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  const actual = rows.filter((r) => Object.hasOwn(r, 'id'));
  assert.equal(actual.length, 47);
  assert.equal(new Set(actual.map((r) => r.id)).size, 47);
  let successes = 0;
  for (const c of facts.cases) {
    const a = actual.find((r) => r.id === c.id);
    assert.ok(a, c.id);
    assert.equal(a.mode, c.mode);
    assert.equal(a.actualCode, c.expectedCode, c.id);
    if (c.expectedCode === 'OK') {
      successes++;
      assert.equal(a.blobHex, c.expectedBlobHex, c.id);
      assert.equal(a.aadHex, c.expectedAADHex, c.id);
      assert.deepEqual(a.fields, c.expectedFields, c.id);
    } else {
      assert.equal(a.blobHex, null, c.id);
      assert.equal(a.aadHex, null, c.id);
      assert.equal(a.fields, null, c.id);
    }
  }
  const summary = rows.at(-1);
  assert.equal(summary.result, 'passed');
  assert.equal(summary.cases, 47);
  assert.equal(summary.failures, 0);
  assert.equal(successes, 8);
  console.log(
    JSON.stringify({
      result: 'passed',
      actualCases: 47,
      structuralSuccesses: 8,
      refusals: 39,
      authenticated: false,
      secretsAvailable: false,
      fundsAuthorized: false,
    }),
  );
} else {
  throw new Error('ARGUMENTS');
}
