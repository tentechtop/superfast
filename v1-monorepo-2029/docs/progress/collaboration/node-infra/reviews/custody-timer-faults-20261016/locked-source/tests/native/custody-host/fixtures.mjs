import { createCipheriv, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const output = resolve(process.argv[2]);
mkdirSync(output, { recursive: true });
const corpus = JSON.parse(readFileSync('tests/vectors/wallet/wallet-recovery-v0.1.json', 'utf8'));
const anchor = corpus.officialAnchors[0];
const expected = corpus.cases[0].expected;
const profile = createHash('sha256')
  .update(
    readFileSync('native/wallet-custody/payload/profile-v1.txt', 'utf8').replaceAll('\r\n', '\n'),
  )
  .digest();
const entropy = Buffer.from(anchor.entropyHex, 'hex'),
  pass = Buffer.from('TREZOR');
const payload = Buffer.alloc(49 + entropy.length + pass.length);
payload.write('SFRECOV1');
payload[8] = 1;
profile.copy(payload, 10);
payload[46] = entropy.length;
entropy.copy(payload, 47);
payload.writeUInt16LE(pass.length, 47 + entropy.length);
pass.copy(payload, 49 + entropy.length);
const aad = Buffer.alloc(165);
aad.write('SFVAULT1');
aad.writeUInt16LE(1, 8);
aad.writeUInt16LE(1, 10);
aad[12] = 7;
profile.copy(aad, 28);
Buffer.from(expected.publicKeyHex, 'hex').copy(aad, 64);
Buffer.from(expected.addressHex, 'hex').copy(aad, 129);
aad.writeUInt32LE(payload.length + 16, 149);
const key = Buffer.alloc(32, 0x42),
  files = [];
function seal(name, header, plain) {
  const cipher = createCipheriv('aes-256-gcm', key, header.subarray(153, 165));
  cipher.setAAD(header);
  const blob = Buffer.concat([header, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  write(name, blob);
  return blob;
}
function write(name, blob) {
  writeFileSync(join(output, name + '.bin'), blob);
  files.push({ name, bytes: blob.length, sha256: createHash('sha256').update(blob).digest('hex') });
}
const baseline = seal('valid', aad, payload);
for (const [name, offset] of [
  ['tag', baseline.length - 1],
  ['cipher', 170],
  ['aad', 140],
  ['nonce', 153],
]) {
  const b = Buffer.from(baseline);
  b[offset] ^= 1;
  write(name, b);
}
for (const [name, offset] of [
  ['identity-address', 129],
  ['identity-public', 65],
  ['metadata-profile', 28],
  ['metadata-index', 60],
  ['wallet', 12],
]) {
  const a = Buffer.from(aad);
  a[offset] ^= 1;
  seal(name, a, payload);
}
for (const [name, offset] of [
  ['payload-magic', 0],
  ['payload-profile', 10],
  ['entropy', 47],
]) {
  const p = Buffer.from(payload);
  p[offset] ^= 1;
  seal(name, aad, p);
}
writeFileSync(
  join(output, 'reference.json'),
  JSON.stringify(
    {
      publicTestDataOnly: true,
      sources: [
        'fixed official-english-00-path-zero, no old KDF/normalizer rerun',
        'Node/OpenSSL independent AES256GCM fixture encryption',
      ],
      sourceCorpusSha256: createHash('sha256')
        .update(readFileSync('tests/vectors/wallet/wallet-recovery-v0.1.json'))
        .digest('hex'),
      expected,
      profileHex: profile.toString('hex'),
      files,
    },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify({ fixtures: files.length, publicOnly: true }));
