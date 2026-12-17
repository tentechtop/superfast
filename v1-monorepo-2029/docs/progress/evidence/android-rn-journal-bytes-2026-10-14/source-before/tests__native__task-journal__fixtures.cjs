// Serialize independently saved public Python facts; never compute expected CRC.
const fs = require('node:fs');
const path = require('node:path');
const corpus = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../vectors/wallet/task-journal-v0.1.json'), 'utf8'),
);
if (corpus.format !== 'superfast.f8.task-journal-vectors.v1' || corpus.publicTestDataOnly !== true)
  throw new Error('PUBLIC_FACTS');
const lines = [
  '/* Generated from fixed PUBLIC_TEST Python facts. Not financial authority. */',
  '#ifndef TASK_JOURNAL_VECTORS_H',
  '#define TASK_JOURNAL_VECTORS_H',
  '#include <stdint.h>',
  '#include <stddef.h>',
];
function bytes(name, hex) {
  if (typeof hex !== 'string' || hex.length % 2 || /[^0-9a-f]/.test(hex))
    throw new Error('PUBLIC_HEX');
  const entries = Array.from(
    Buffer.from(hex, 'hex'),
    (value) => '0x' + value.toString(16).padStart(2, '0'),
  );
  lines.push('static const uint8_t ' + name + '[] = {');
  if (entries.length === 0)
    lines.push('  0x00, /* backing byte only; actual carrier length remains zero */');
  for (let i = 0; i < entries.length; i += 16)
    lines.push('  ' + entries.slice(i, i + 16).join(', ') + ',');
  lines.push('};');
}
for (const [index, fact] of corpus.fileFacts.entries()) {
  bytes('tj_fact_' + index + '_id', fact.journalIDHex);
  bytes('tj_fact_' + index + '_file', fact.fileHex);
  bytes('tj_fact_' + index + '_payload', fact.payloadHex);
}
lines.push(
  'struct tj_public_fact { const char *id; const uint8_t *journal_id; const uint8_t *file; size_t file_length; const uint8_t *payload; size_t payload_length; uint64_t revision; const char *expected_code; };',
  'static const struct tj_public_fact tj_public_facts[] = {',
);
for (const [index, fact] of corpus.fileFacts.entries()) {
  lines.push(
    '  {' +
      JSON.stringify(fact.id) +
      ', tj_fact_' +
      index +
      '_id, tj_fact_' +
      index +
      '_file, ' +
      fact.fileHex.length / 2 +
      ', tj_fact_' +
      index +
      '_payload, ' +
      fact.payloadHex.length / 2 +
      ', UINT64_C(' +
      fact.revision +
      '), ' +
      JSON.stringify(fact.expectedCode) +
      '},',
  );
}
lines.push(
  '};',
  '#define TJ_PUBLIC_FACT_COUNT (sizeof(tj_public_facts) / sizeof(tj_public_facts[0]))',
  '#endif',
  '',
);
const output = lines.join('\n');
if (process.argv.length === 4 && process.argv[2] === '--out')
  fs.writeFileSync(process.argv[3], output, { flag: 'wx' });
else if (process.argv.length === 2) process.stdout.write(output);
else throw new Error('PUBLIC_ARGUMENTS');
