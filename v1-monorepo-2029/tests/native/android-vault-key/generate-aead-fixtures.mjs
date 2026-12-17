import { createCipheriv, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Public synthetic reference. Never imported into a product or used as a wallet key.
const destination = resolve(process.argv[2]);
mkdirSync(destination, { recursive: true });
const fixtures = [];
for (const size of [1, 32, 4096]) {
  const input = Buffer.from(Array.from({ length: size }, (_, i) => (i * 17 + 3) & 255));
  const aad = Buffer.alloc(165);
  aad.write('SFVAULT1');
  aad.writeUInt16LE(1, 8);
  aad.writeUInt16LE(1, 10);
  aad[12] = 1;
  aad[28] = 1;
  aad[64] = 4;
  aad.writeUInt32LE(size + 16, 149);
  const cipher = createCipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12));
  cipher.setAAD(aad);
  const output = Buffer.concat([cipher.update(input), cipher.final(), cipher.getAuthTag()]);
  writeFileSync(join(destination, `${size}.bin`), output);
  fixtures.push({
    size,
    outputLength: output.length,
    sha256: createHash('sha256').update(output).digest('hex'),
  });
}
writeFileSync(
  join(destination, 'reference.json'),
  JSON.stringify(
    {
      format: 'superfast.public-aead-reference.v1',
      provider: process.versions.openssl,
      syntheticOnly: true,
      fixtures,
    },
    null,
    2,
  ) + '\n',
);
