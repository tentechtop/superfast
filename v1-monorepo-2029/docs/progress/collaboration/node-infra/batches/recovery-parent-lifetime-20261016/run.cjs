const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const dir = __dirname;
const request = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (!/^[a-z0-9-]+$/.test(request.name)) throw new Error('command name');
const out = path.join(dir, request.name + '.stdout.raw');
const err = path.join(dir, request.name + '.stderr.raw');
const fdout = fs.openSync(out, 'wx');
const fderr = fs.openSync(err, 'wx');
const startedAt = new Date().toISOString();
let result;
try { result = spawnSync(request.program, request.args, { cwd: request.cwd || process.cwd(), shell: false, windowsHide: true, stdio: ['ignore', fdout, fderr] }); }
finally { fs.closeSync(fdout); fs.closeSync(fderr); }
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const record = { ...request, startedAt, endedAt: new Date().toISOString(), exitCode: result.status, signal: result.signal, spawnError: result.error?.code || null, stdout: out, stderr: err, stdoutRawSha256: sha(out), stderrRawSha256: sha(err) };
const log = path.join(dir, 'commands.json');
const commands = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
commands.push(record); fs.writeFileSync(log, JSON.stringify(commands, null, 2) + '\n');
console.log(JSON.stringify({ name: request.name, exitCode: result.status, signal: result.signal, spawnError: record.spawnError, stdoutBytes: fs.statSync(out).size, stderrBytes: fs.statSync(err).size }));
process.exitCode = result.error ? 1 : (result.status ?? 1);