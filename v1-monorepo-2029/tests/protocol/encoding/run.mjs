import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CodecError,
  decode,
  encode,
  fromJsonValue,
  HARD_LIMITS,
  toJsonValue,
  VERSION,
} from './codec.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const sourcePaths = [
  'tests/protocol/encoding/codec.mjs',
  'tests/protocol/encoding/codec.test.mjs',
  'tests/protocol/encoding/vectors.json',
  'tests/protocol/encoding/README.md',
  'tests/protocol/encoding/run.mjs',
  'docs/protocol-freeze/encoding-primitives.md',
];

function sourceHashes() {
  return sourcePaths.map((path) => ({
    path,
    algorithm: 'sha256-utf8-LF',
    sha256: createHash('sha256')
      .update(readFileSync(resolve(root, path), 'utf8').replace(/\r\n?/g, '\n'))
      .digest('hex'),
  }));
}

function fromHex(hex) {
  assert.equal(typeof hex, 'string');
  assert.match(hex, /^(?:[0-9a-f]{2})*$/);
  return new Uint8Array(Buffer.from(hex, 'hex'));
}

function runVectors(vectors) {
  const rows = [];
  const ids = new Set();
  assert.equal(vectors.format, 'superfast.f2.literal-vectors.v1');
  assert.ok(vectors.valid.length > 0 && vectors.invalid.length > 0);
  for (const vector of [...vectors.valid, ...vectors.invalid]) {
    assert.equal(typeof vector.id, 'string');
    assert.ok(vector.id.length > 0 && !ids.has(vector.id), 'unique nonempty vector ID required');
    ids.add(vector.id);
  }
  for (const vector of vectors.valid) {
    const row = {
      id: vector.id,
      kind: 'valid',
      expectedHex: vector.hex,
      expectedValue: vector.value,
    };
    try {
      const typed = fromJsonValue(vector.schema, vector.value, vector.limits);
      row.actualHex = Buffer.from(encode(vector.schema, typed, vector.limits)).toString('hex');
      row.actualValue = toJsonValue(decode(vector.schema, fromHex(vector.hex), vector.limits));
      assert.equal(row.actualHex, vector.hex);
      assert.deepEqual(row.actualValue, vector.value);
      row.result = 'passed';
    } catch (error) {
      row.result = 'failed';
      row.error = { name: error.name, code: error.code ?? null, message: error.message };
    }
    rows.push(row);
  }
  for (const vector of vectors.invalid) {
    const row = {
      id: vector.id,
      kind: 'invalid',
      operation: vector.operation,
      expectedErrorCode: vector.errorCode,
    };
    try {
      if (vector.operation === 'decode') {
        decode(vector.schema, fromHex(vector.hex), vector.limits);
      } else if (vector.operation === 'fromJsonValue') {
        fromJsonValue(vector.schema, vector.value, vector.limits);
      } else if (vector.operation === 'encode') {
        encode(
          vector.schema,
          fromJsonValue(vector.schema, vector.value, vector.limits),
          vector.limits,
        );
      } else {
        throw new Error('unknown fixture operation');
      }
      row.actualErrorCode = null;
      row.result = 'failed';
      row.error = { message: 'invalid vector unexpectedly accepted' };
    } catch (error) {
      row.actualErrorCode = error instanceof CodecError ? error.code : null;
      row.result = row.actualErrorCode === vector.errorCode ? 'passed' : 'failed';
      row.error = { name: error.name, code: error.code ?? null, message: error.message };
    }
    rows.push(row);
  }
  return rows;
}

function optionsFrom(args) {
  if (args.length === 0) return { output: null };
  if (args.length !== 2 || args[0] !== '--output' || !args[1]) {
    throw new Error('usage: node tests/protocol/encoding/run.mjs [--output REPORT.json]');
  }
  const output = resolve(root, args[1]);
  const evidenceRoot = resolve(root, 'docs/progress/evidence/f2-codec-2026-10-12');
  if (
    dirname(output).toLowerCase() !== evidenceRoot.toLowerCase() ||
    !/^(?:final|wip)[a-z0-9-]*-node\.json$/.test(basename(output))
  ) {
    throw new Error(
      'report must be a final*-node.json or wip*-node.json in this batch evidence directory',
    );
  }
  return { output };
}

function main() {
  const options = optionsFrom(process.argv.slice(2));
  const hashes = sourceHashes();
  const vectors = JSON.parse(
    readFileSync(resolve(root, 'tests/protocol/encoding/vectors.json'), 'utf8'),
  );
  const command = [
    process.execPath,
    '--test',
    '--test-reporter=tap',
    resolve(root, 'tests/protocol/encoding/codec.test.mjs'),
  ];
  const unit = spawnSync(command[0], command.slice(1), {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  });
  const countOf = (name) => {
    const match = (unit.stdout ?? '').match(new RegExp(`^# ${name} (\\d+)$`, 'm'));
    return match ? Number(match[1]) : null;
  };
  const unitCounts = Object.fromEntries(
    ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map((name) => [name, countOf(name)]),
  );
  const rows = runVectors(vectors);
  const unchanged = JSON.stringify(hashes) === JSON.stringify(sourceHashes());
  const unitPassed =
    unit.status === 0 &&
    unitCounts.tests > 0 &&
    unitCounts.pass === unitCounts.tests &&
    unitCounts.fail === 0 &&
    unitCounts.cancelled === 0 &&
    unitCounts.skipped === 0 &&
    unitCounts.todo === 0;
  const passed = unitPassed && rows.every((row) => row.result === 'passed') && unchanged;
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    result: passed ? 'passed' : 'failed',
    actualExitCode: passed ? 0 : 1,
    codec: {
      name: 'BoundedBorshPrimitivesReference',
      version: VERSION,
      command: [process.execPath, ...process.argv.slice(1)],
      runtime: {
        version: process.version,
        executable: process.execPath,
        platform: process.platform,
        architecture: process.arch,
      },
      sourceHashes: hashes,
      sourcesUnchangedDuringRun: unchanged,
      hardLimits: HARD_LIMITS,
    },
    unitTests: {
      command,
      actualExitCode: unit.status,
      signal: unit.signal,
      result: unitPassed ? 'passed' : 'failed',
      counts: unitCounts,
      error: unit.error ? { code: unit.error.code, message: unit.error.message } : null,
      stdout: unit.stdout ?? '',
      stderr: unit.stderr ?? '',
    },
    vectors: {
      valid: vectors.valid.length,
      invalid: vectors.invalid.length,
      passed: rows.filter((row) => row.result === 'passed').length,
      failed: rows.filter((row) => row.result === 'failed').length,
      rows,
    },
    scope:
      'Offline primitive literal bytes and strict Node host/limit checks; no production messages, network, cryptography, Go/native platform verification, complete Borsh implementation or F2 freeze approval.',
  };
  if (options.output) {
    mkdirSync(dirname(options.output), { recursive: true });
    writeFileSync(options.output, `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(options.output.replace(/\.json$/, '.unit.stdout.txt'), unit.stdout ?? '');
    writeFileSync(options.output.replace(/\.json$/, '.unit.stderr.txt'), unit.stderr ?? '');
  }
  process.stdout.write(
    `${JSON.stringify({ result: report.result, actualExitCode: report.actualExitCode, validVectors: vectors.valid.length, invalidVectors: vectors.invalid.length, failedVectors: report.vectors.failed, unitExitCode: unit.status, output: options.output })}\n`,
  );
  process.exitCode = report.actualExitCode;
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error.stack}\n`);
  process.exitCode = 1;
}
