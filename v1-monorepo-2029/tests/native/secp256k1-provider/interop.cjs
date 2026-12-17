// Explicit PUBLIC_TEST fixtures only; never a product key or signing bridge.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const fixturePath = path.join(root, 'tests/vectors/wallet/native-signature-provider-v0.1.json');
function read(p) {
  const b = fs.readFileSync(p);
  assert.ok(b.length <= 1024 * 1024, 'bounded input');
  return JSON.parse(b);
}
const facts = read(fixturePath);
assert.equal(facts.format, 'superfast.f8.native-signature-provider-vectors.v1');
assert.equal(facts.publicTestDataOnly, true);
assert.equal(facts.productionAccepted, false);
assert.equal(facts.fundsAuthorized, false);
assert.equal(facts.cases.length, 9);
const hex = (text, bytes) => {
  assert.ok(typeof text === 'string' && /^[0-9a-f]+$/.test(text));
  assert.equal(text.length, bytes * 2);
  return new Uint8Array(Buffer.from(text, 'hex'));
};
const seen = new Set();
for (const c of facts.cases) {
  assert.equal(c.publicTestDataOnly, true);
  assert.ok(/^[a-z0-9-]{1,100}$/.test(c.id) && !seen.has(c.id));
  seen.add(c.id);
  assert.ok(['0'.repeat(63) + '1', '0'.repeat(63) + '2'].includes(c.secretScalarHex));
  hex(c.digestHex, 32);
  hex(c.publicKeyHex, 65);
  hex(c.signatureHex, 65);
}
const args = process.argv.slice(2);
if (args[0] === '--header' && args.length === 2) {
  const header = [
    '/* Generated only from fixed PUBLIC_TEST independent facts. */',
    '#ifndef NSP_VECTORS_H',
    '#define NSP_VECTORS_H',
    'typedef struct { const char *id, *scalar_hex, *digest_hex, *public_hex, *signature_hex; } nsp_vector;',
    '#define NSP_VECTOR_COUNT 9',
    'static const nsp_vector nsp_vectors[NSP_VECTOR_COUNT] = {',
    ...facts.cases.map(
      (c) =>
        `  {"${c.id}", "${c.secretScalarHex}", "${c.digestHex}", "${c.publicKeyHex}", "${c.signatureHex}"},`,
    ),
    '};',
    '#endif',
    '',
  ].join('\n');
  fs.writeFileSync(args[1], header, { flag: 'wx' });
  console.log(JSON.stringify({ result: 'passed', publicTestDataOnly: true, headerCases: 9 }));
} else if (args[0] === '--packets' && args.length === 3) {
  const b = fs.readFileSync(args[1]);
  assert.ok(b.length <= 1024 * 1024);
  const rows = b
    .toString('utf8')
    .split(/\r?\n/)
    .filter((s) => s.startsWith('{'))
    .map((s) => JSON.parse(s));
  const actual = rows.filter((r) => Object.hasOwn(r, 'id'));
  assert.equal(actual.length, 9);
  assert.equal(new Set(actual.map((r) => r.id)).size, 9);
  for (const c of facts.cases) {
    const a = actual.find((r) => r.id === c.id);
    assert.ok(a, c.id);
    assert.equal(a.publicKeyHex, c.publicKeyHex, c.id);
    assert.equal(a.signatureHex, c.signatureHex, c.id);
  }
  const codec = require(path.join(root, '.build/shared/wallet-ui/src/accountEnvelope.js'));
  const packets = facts.cases
    .filter((c) => Object.hasOwn(c, 'rawHex'))
    .map((c) => {
      const a = actual.find((r) => r.id === c.id);
      const raw = hex(c.rawHex, c.rawHex.length / 2);
      const signature = hex(a.signatureHex, 65);
      const limits = codec.defaultAccountEnvelopeLimits();
      const envelope = codec.encodeAccountEnvelope(
        { version: 1, suite: 1, raw, signature },
        limits,
      );
      assert.equal(Buffer.from(envelope).toString('hex'), c.envelopeHex, c.id);
      const decoded = codec.decodeAccountEnvelope(envelope, limits);
      assert.deepEqual(decoded.raw, raw);
      assert.deepEqual(decoded.signature, signature);
      return {
        caseID: c.id,
        maxEnvelopeBytes: 398,
        envelopeHex: Buffer.from(envelope).toString('hex'),
        origin: 'client-encoded',
      };
    });
  assert.equal(packets.length, 6);
  const output = { format: 'superfast.f8.account-envelope-client-packets.v1', packets };
  fs.writeFileSync(args[2], JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
  console.log(
    JSON.stringify({
      result: 'passed',
      actualNativeSignatures: 9,
      sharedEncodings: 6,
      fundsAuthorized: false,
    }),
  );
} else if (args[0] === '--check' && args.length === 3) {
  const packets = read(args[1]);
  const result = read(args[2]);
  assert.equal(packets.format, 'superfast.f8.account-envelope-client-packets.v1');
  assert.equal(result.format, 'superfast.f8.account-envelope-client-go-result.v1');
  assert.equal(packets.packets.length, 6);
  assert.equal(result.results.length, 6);
  assert.deepEqual(
    [result.acceptedTransaction, result.fundsAuthorized, result.applied],
    [false, false, false],
  );
  const protocol = facts.cases.filter((c) => Object.hasOwn(c, 'rawHex'));
  for (let i = 0; i < protocol.length; i++) {
    const c = protocol[i],
      p = packets.packets[i],
      a = result.results[i];
    assert.equal(p.caseID, c.id);
    assert.equal(p.envelopeHex, c.envelopeHex);
    assert.equal(a.caseID, c.id);
    assert.equal(a.actualCode, 'OK');
    assert.equal(a.cryptographicMatch, true);
    assert.equal(a.publicKeyHex, c.publicKeyHex);
    assert.equal(a.addressHex, c.addressHex);
    assert.equal(a.signingDigestHex, c.digestHex);
    assert.equal(a.candidateTxIDHex, c.candidateTxIDHex);
  }
  console.log(
    JSON.stringify({
      result: 'passed',
      actualNativeSignaturesMatchedByLinux: 6,
      productionAccepted: false,
      fundsAuthorized: false,
    }),
  );
} else {
  throw new Error('ARGUMENTS');
}
