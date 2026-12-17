/** Actual new codec packets for independent Go verification; all data public. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const modulePath = path.resolve(
  process.env.SUPERFAST_ACCOUNT_ENVELOPE_MODULE ||
    path.join(root, '.build/shared/wallet-ui/src/accountEnvelope.js'),
);
const codec = require(modulePath);
const vectorPath = path.join(root, 'tests/vectors/transactions/account-proof-v0.1.json');
const facts = JSON.parse(fs.readFileSync(vectorPath, 'utf8'));
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hex = (value) => Buffer.from(value).toString('hex');
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));
const startedAt = new Date().toISOString();
const packets = [];
let encoded = 0,
  rejected = 0,
  decodedCalls = 0,
  encodedCalls = 0;
assert.equal(facts.format, 'superfast.f2f3.account-proof-vectors.v1');
assert.equal(facts.verifyCases.length, 60);
for (const entry of facts.verifyCases) {
  const input = bytes(entry.envelopeHex);
  const syntaxPass = ['OK', 'RECOVERY', 'SIGNER_MISMATCH'].includes(entry.expectedCode);
  let own,
    code = null;
  decodedCalls++;
  try {
    own = codec.decodeAccountEnvelope(input, {
      maxInputBytes: entry.maxEnvelopeBytes,
      maxOutputBytes: 398,
    });
  } catch (failure) {
    assert.ok(failure instanceof codec.AccountEnvelopeError);
    assert.equal(failure.code, entry.expectedCode);
    assert.equal(failure.message, failure.code);
    code = failure.code;
  }
  assert.equal(own !== undefined, syntaxPass, entry.id);
  if (own === undefined) {
    rejected++;
    packets.push({
      caseID: entry.id,
      maxEnvelopeBytes: entry.maxEnvelopeBytes,
      envelopeHex: entry.envelopeHex,
      origin: 'public-fixture-rejected-by-client',
      codec: { decode: 'rejected', encode: 'not_attempted', errorCode: code },
      expectedGoCode: entry.expectedCode,
      expected: entry.expected,
    });
    continue;
  }
  encodedCalls++;
  const output = codec.encodeAccountEnvelope(own, codec.defaultAccountEnvelopeLimits());
  assert.equal(hex(output), entry.envelopeHex);
  decodedCalls++;
  const repeated = codec.decodeAccountEnvelope(output, codec.defaultAccountEnvelopeLimits());
  assert.equal(hex(repeated.raw), hex(own.raw));
  assert.equal(hex(repeated.signature), hex(own.signature));
  if (entry.expected !== null) {
    assert.equal(hex(repeated.raw), entry.expected.rawHex);
    assert.equal(hex(repeated.signature), entry.expected.signatureHex);
  }
  encoded++;
  packets.push({
    caseID: entry.id,
    maxEnvelopeBytes: entry.maxEnvelopeBytes,
    envelopeHex: hex(output),
    origin: 'client-encoded',
    codec: { decode: 'passed', encode: 'passed', errorCode: null },
    expectedGoCode: entry.expectedCode,
    expected: entry.expected,
  });
}
assert.equal(encoded + rejected, 60);
const report = {
  format: 'superfast.f8.account-envelope-client-packets.v1',
  meaning:
    'syntax processing only; Go recovery and signer matching remain independently required; no secrets, signing, acceptance or funds authorization',
  startedAt,
  finishedAt: new Date().toISOString(),
  result: 'passed',
  runtime: {
    version: process.version,
    executable: process.execPath,
    platform: process.platform,
    arch: process.arch,
  },
  sources: [
    __filename,
    modulePath,
    vectorPath,
    ...Object.keys(require.cache).filter(
      (filename) =>
        filename !== __filename &&
        filename !== modulePath &&
        filename.endsWith(path.sep + 'accountIntent.js'),
    ),
  ].map((filename) => ({
    path: filename,
    bytes: fs.statSync(filename).size,
    rawSha256: hash(fs.readFileSync(filename)),
  })),
  counts: {
    packets: packets.length,
    clientEncoded: encoded,
    codecRejectedOriginals: rejected,
    actualDecodeCalls: decodedCalls,
    actualEncodeCalls: encodedCalls,
    positiveGoExpectations: packets.filter((packet) => packet.expectedGoCode === 'OK').length,
    recoveryGoExpectations: packets.filter((packet) => packet.expectedGoCode === 'RECOVERY').length,
    signerMismatchGoExpectations: packets.filter(
      (packet) => packet.expectedGoCode === 'SIGNER_MISMATCH',
    ).length,
  },
  flags: {
    signatureGenerated: false,
    recoveredByClient: false,
    signatureVerifiedByClient: false,
    fundsAuthorized: false,
  },
  packets,
};
const output = JSON.stringify(report, null, 2) + '\n';
if (process.argv.length === 4 && process.argv[2] === '--out') {
  const outputPath = path.resolve(process.argv[3]);
  fs.writeFileSync(outputPath, output, { flag: 'wx' });
  process.stdout.write(
    JSON.stringify({
      path: outputPath,
      result: report.result,
      counts: report.counts,
      rawSha256: hash(output),
    }) + '\n',
  );
} else {
  assert.equal(process.argv.length, 2, 'Usage: node run.cjs [--out NEW_PATH]');
  process.stdout.write(output);
}
