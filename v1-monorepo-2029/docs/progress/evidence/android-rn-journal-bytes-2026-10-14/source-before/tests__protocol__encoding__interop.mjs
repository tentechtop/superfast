// Compare Node directly with independently generated Python stdlib byte facts.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, encode, fromJsonValue, toJsonValue } from './codec.mjs';

export const VERSION = '0.1.0';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const sourcePaths = [
  'tests/protocol/encoding/codec.mjs',
  'tests/protocol/encoding/codec.test.mjs',
  'tests/protocol/encoding/vectors.json',
  'tests/protocol/encoding/README.md',
  'tests/protocol/encoding/run.mjs',
  'tests/protocol/encoding/reference.py',
  'tests/protocol/encoding/interop.mjs',
  'docs/protocol-freeze/encoding-primitives.md',
];
function localPath(path, mustExist = false) {
  assert.equal(typeof path, 'string');
  const absolute = resolve(root, path);
  const inside = relative(root, absolute);
  assert(inside && !inside.startsWith('..') && !isAbsolute(inside), 'path outside checkout');
  const existing = realpathSync(mustExist ? absolute : dirname(absolute));
  const actual = relative(realpathSync(root), existing);
  assert(!actual.startsWith('..') && !isAbsolute(actual), 'symlink outside checkout');
  return absolute;
}
function hash(path) {
  return createHash('sha256')
    .update(readFileSync(localPath(path, true), 'utf8').replaceAll('\r\n', '\n'))
    .digest('hex');
}
const args = process.argv.slice(2);
assert.equal(args.length, 4, 'use --vectors PATH --output PATH');
assert.equal(args[0], '--vectors');
assert.equal(args[2], '--output');
const inputPath = args[1].replaceAll('\\', '/');
const input = localPath(inputPath, true);
const output = localPath(args[3]);
const outputName = relative(root, output).replaceAll('\\', '/').toLowerCase();
assert(
  /^docs\/progress\/evidence\/f2-codec-2026-10-12\/(?:final|wip)[a-z0-9-]*-interop\.json$/.test(
    outputName,
  ),
  'output must be a final*-interop.json or wip*-interop.json in this batch evidence directory',
);
const key = (path) => (process.platform === 'win32' ? path.toLowerCase() : path);
assert.notEqual(key(input), key(output), 'cannot overwrite input');
assert(
  !sourcePaths.some((path) => key(localPath(path, true)) === key(output)),
  'cannot overwrite source',
);
assert(statSync(input).size <= 1024 * 1024, 'fixture byte budget');
const fixture = JSON.parse(readFileSync(input, 'utf8'));
assert.equal(fixture.format, 'superfast.f2.python-derived.v1');
assert.equal(fixture.seed, 20261012);
assert(Array.isArray(fixture.cases) && fixture.cases.length > 0 && fixture.cases.length <= 1000);
const paths = [...sourcePaths, inputPath];
const sourceHashes = paths.map((path) => ({
  path,
  algorithm: 'sha256-utf8-LF',
  sha256: hash(path),
}));
const seen = new Set();
const checks = fixture.cases.map((row) => {
  try {
    assert.equal(typeof row.id, 'string');
    assert(!seen.has(row.id), 'duplicate id');
    seen.add(row.id);
    assert(typeof row.hex === 'string' && /^(?:[0-9a-f]{2})*$/.test(row.hex));
    assert(row.hex.length <= 131072, 'fixture hex budget');
    const encoded = Buffer.from(encode(row.schema, fromJsonValue(row.schema, row.value))).toString(
      'hex',
    );
    // Decode the Python expected bytes, independently of Node encode's output.
    const decoded = toJsonValue(decode(row.schema, new Uint8Array(Buffer.from(row.hex, 'hex'))));
    assert.equal(encoded, row.hex);
    assert.deepEqual(decoded, row.value);
    return { id: row.id, result: 'passed', actualHex: encoded, decoded };
  } catch (error) {
    return { id: row.id, result: 'failed', error: error.message };
  }
});
const stable = sourceHashes.every((entry) => hash(entry.path) === entry.sha256);
const passed = stable && checks.every((entry) => entry.result === 'passed');
const report = {
  result: passed ? 'passed' : 'failed',
  actualExitCode: passed ? 0 : 1,
  recordedAt: new Date().toISOString(),
  version: VERSION,
  command: [process.execPath, ...process.argv.slice(1)],
  runtime: process.version,
  platform: process.platform,
  arch: process.arch,
  scope:
    'Python independently produces integer little-endian and Unicode UTF8 facts; Node compares expected bytes and decodes those bytes. Same Windows host; no native/cross-platform/network/signature acceptance.',
  sourceStable: stable,
  sourceHashes,
  count: checks.length,
  checks,
};
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify({
    result: report.result,
    count: report.count,
    sourceStable: stable,
    failed: checks.filter((row) => row.result !== 'passed'),
  }),
);
process.exitCode = report.actualExitCode;
