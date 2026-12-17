// Public fixtures only. This producer assembles existing signatures; it never
// generates a signature, reads a key or grants trusted state or funds authority.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '../../..');
const fixturePath = path.join(
  root,
  'tests/vectors/transactions/signed-account-execution-v0.1.json',
);
const modulePath = path.join(root, '.build/shared/wallet-ui/src/accountEnvelope.js');
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 2 && args[0] === '--out'), 'arguments');
const source = fs.readFileSync(fixturePath);
assert.ok(source.length <= 4 * 1024 * 1024, 'fixture budget');
const fixtures = JSON.parse(source);
assert.equal(fixtures.format, 'superfast.f3.signed-account-execution-vectors.v1');
assert.equal(fixtures.publicTestDataOnly, true);
assert.equal(fixtures.fixtures.length, 6);
const codec = require(modulePath);
const limits = codec.defaultAccountEnvelopeLimits();
const seen = new Set();
const packets = fixtures.fixtures.map((fixture) => {
  assert.ok(/^[a-z0-9-]{1,100}$/.test(fixture.id) && !seen.has(fixture.id), 'fixture ID');
  seen.add(fixture.id);
  assert.equal(fixture.publicTestDataOnly, true);
  assert.ok(/^[a-f0-9]+$/.test(fixture.envelopeHex), 'fixture hex');
  const original = new Uint8Array(Buffer.from(fixture.envelopeHex, 'hex'));
  const decoded = codec.decodeAccountEnvelope(original, limits);
  const actual = codec.encodeAccountEnvelope(decoded, limits);
  assert.deepEqual(actual, original, 'complete bytes');
  const after = codec.decodeAccountEnvelope(actual, limits);
  assert.deepEqual(after.raw, decoded.raw, 'raw');
  assert.deepEqual(after.signature, decoded.signature, 'signature');
  return { fixtureID: fixture.id, envelopeHex: Buffer.from(actual).toString('hex') };
});
const bind = (p) => {
  const bytes = fs.readFileSync(p);
  return {
    path: path.relative(root, p).replaceAll('\\', '/'),
    bytes: bytes.length,
    rawSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  };
};
const result = {
  format: 'superfast.f2f3.signed-account-client-packets.v1',
  result: 'passed',
  publicTestDataOnly: true,
  counts: { fixtures: 6, clientEncoded: 6, decodeCalls: 12, encodeCalls: 6 },
  sourceBindings: [
    bind(__filename),
    bind(fixturePath),
    bind(modulePath),
    bind(path.join(root, '.build/shared/wallet-ui/src/accountIntent.js')),
    bind(path.join(root, 'packages/wallet-ui/src/accountEnvelope.ts')),
    bind(path.join(root, 'packages/wallet-ui/src/accountIntent.ts')),
  ],
  packets,
  signedByClient: false,
  recoveredByClient: false,
  productionAccepted: false,
  fundsAuthorized: false,
  chainExecuted: false,
};
const output = JSON.stringify(result, null, 2) + '\n';
if (args.length) fs.writeFileSync(path.resolve(args[1]), output, { flag: 'wx' });
else process.stdout.write(output);
