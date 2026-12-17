// Compare real Linux verifier output with independent, previously fixed public
// facts. Packet expectations are never accepted as an oracle for this check.
const assert = require('node:assert/strict');
const fs = require('node:fs');

function read(filename) {
  assert.ok(fs.statSync(filename).size <= 1024 * 1024, 'bounded report');
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}
const [packetFile, resultFile] = process.argv.slice(2);
assert.ok(packetFile && resultFile, 'pass actual client packets and Go result paths');
const packets = read(packetFile);
const result = read(resultFile);
const facts = read('tests/vectors/transactions/account-proof-v0.1.json');
assert.equal(packets.format, 'superfast.f8.account-envelope-client-packets.v1');
assert.equal(result.format, 'superfast.f8.account-envelope-client-go-result.v1');
assert.equal(facts.format, 'superfast.f2f3.account-proof-vectors.v1');
assert.equal(packets.packets.length, 60);
assert.equal(result.results.length, 60);
assert.equal(facts.verifyCases.length, 60);
assert.deepEqual(
  [result.acceptedTransaction, result.fundsAuthorized, result.applied],
  [false, false, false],
);
let matches = 0;
let clientEncoded = 0;
for (let i = 0; i < 60; i++) {
  const sent = packets.packets[i];
  const actual = result.results[i];
  const independent = facts.verifyCases[i];
  assert.equal(sent.caseID, independent.id);
  assert.equal(actual.caseID, independent.id);
  assert.equal(actual.actualCode, independent.expectedCode, independent.id);
  assert.equal(actual.cryptographicMatch, independent.expectedCode === 'OK', independent.id);
  assert.equal(sent.envelopeHex, independent.envelopeHex, independent.id);
  if (sent.origin === 'client-encoded') {
    clientEncoded++;
    assert.equal(sent.codec.decode, 'passed');
    assert.equal(sent.codec.encode, 'passed');
  } else {
    assert.equal(sent.origin, 'public-fixture-rejected-by-client');
    assert.equal(sent.codec.decode, 'rejected');
    assert.equal(sent.codec.encode, 'not_attempted');
  }
  if (actual.cryptographicMatch) {
    matches++;
    assert.equal(sent.origin, 'client-encoded');
    for (const key of ['publicKeyHex', 'addressHex', 'signingDigestHex', 'candidateTxIDHex'])
      assert.equal(actual[key], independent.expected[key], independent.id + ':' + key);
  } else {
    for (const key of ['publicKeyHex', 'addressHex', 'signingDigestHex', 'candidateTxIDHex'])
      assert.ok(!Object.hasOwn(actual, key), independent.id + ':' + key);
  }
}
assert.equal(matches, 5);
assert.equal(clientEncoded, 22);
console.log(
  JSON.stringify({
    result: 'passed',
    packets: 60,
    clientEncoded,
    cryptographicMatches: matches,
    verificationRefusals: 60 - matches,
    acceptedTransaction: false,
    fundsAuthorized: false,
    applied: false,
  }),
);
