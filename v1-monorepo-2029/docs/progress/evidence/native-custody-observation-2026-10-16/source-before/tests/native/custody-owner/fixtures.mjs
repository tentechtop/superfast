import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const source = 'tests/vectors/wallet/wallet-recovery-v0.1.json';
const raw = readFileSync(source),
  corpus = JSON.parse(raw),
  out = process.argv[2];
mkdirSync(out, { recursive: true });
const ids = [
  'public-empty-pass-index-zero',
  'public-empty-pass-index-one',
  'public-empty-pass-index-boundary',
  'public-unicode-pass-composed',
  'public-unicode-pass-decomposed',
  'public-pass-leading-space',
  'public-pass-trailing-space',
];
const selected = ids.map((id) => {
  const c = corpus.cases.find((x) => x.id === id);
  if (!c || c.expectedCode !== 'OK') throw Error('fixture');
  return c;
});
const bytes = (hex) =>
  '{' +
  ([...Buffer.from(hex, 'hex')].map((b) => '0x' + b.toString(16).padStart(2, '0')).join(',') ||
    '0') +
  '}';
writeFileSync(
  out + '/owner_vectors.h',
  '/* Fixed public facts copied from previous independent corpus, not C output. */\n' +
    'typedef struct{const char *id;unsigned char m[1024],p[1024];size_t ml,pl;uint32_t index;unsigned char pub[65],address[20];} owner_fact;\nstatic const owner_fact owner_facts[]={\n' +
    selected
      .map(
        (c) =>
          '{"' +
          c.id +
          '",' +
          bytes(c.mnemonicHex) +
          ',' +
          bytes(c.passphraseHex) +
          ',' +
          c.mnemonicHex.length / 2 +
          ',' +
          c.passphraseHex.length / 2 +
          ',UINT32_C(' +
          c.index +
          '),' +
          bytes(c.expected.publicKeyHex) +
          ',' +
          bytes(c.expected.addressHex) +
          '}',
      )
      .join(',\n') +
    '\n};\n',
);
writeFileSync(
  out + '/selection.json',
  JSON.stringify(
    {
      publicTestDataOnly: true,
      source,
      sourceRawSha256: createHash('sha256').update(raw).digest('hex'),
      selected,
    },
    null,
    2,
  ) + '\n',
);
console.log('Translated 7 fixed public import/identity facts; no old recovery suite execution');
