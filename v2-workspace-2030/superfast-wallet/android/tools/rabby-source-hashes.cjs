'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../rabby-mobile');
const names = execFileSync('git', ['-C', repo, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).split('\0').filter(Boolean).sort();
const sourceHashes = {};
for (const name of names) {
  // Secret/config inputs are deliberately excluded, including upstream .env files.
  if (/(?:^|\/)\.env(?:\.|$)/i.test(name) || /\.(?:p12|jks|keystore|pem|key)$/i.test(name)) continue;
  const file = path.resolve(repo, name);
  if (!file.startsWith(repo + path.sep)) throw new Error('Source inventory escaped the repository.');
  if (!fs.existsSync(file)) throw new Error('Source disappeared while hashing: ' + name);
  if (!fs.statSync(file).isFile()) continue;
  sourceHashes[name] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
process.stdout.write(JSON.stringify(sourceHashes));
