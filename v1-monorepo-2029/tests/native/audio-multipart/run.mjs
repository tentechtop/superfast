import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root = process.cwd();
const out = resolve(process.argv[2] ?? `.build/audio-multipart-${Date.now()}`);
const classes = join(out, 'classes');
mkdirSync(classes, { recursive: true });
const sources = [
  'native/ai-access/android/src/main/java/com/superfast/aiaccess/AudioMultipart.java',
  'tests/native/audio-multipart/AudioMultipartPublicTest.java',
];
const executable = (name) =>
  process.env.JAVA_HOME
    ? join(process.env.JAVA_HOME, 'bin', name + (process.platform === 'win32' ? '.exe' : ''))
    : name;
const commands = [];
function run(name, command, args) {
  const r = spawnSync(command, args, { cwd: root, encoding: 'utf8', windowsHide: true });
  writeFileSync(join(out, `${name}.stdout.raw`), r.stdout ?? '');
  writeFileSync(join(out, `${name}.stderr.raw`), r.stderr ?? '');
  commands.push({ name, command, args, exitCode: r.status });
  if (r.error || r.status !== 0) throw new Error(`${name} failed`);
  return r.stdout;
}
run('compile', executable('javac'), ['--release', '8', '-d', classes, ...sources]);
const stdout = run('public-multipart', executable('java'), [
  '-cp',
  classes,
  'com.superfast.aiaccess.AudioMultipartPublicTest',
]);
writeFileSync(
  join(out, 'result.json'),
  JSON.stringify(
    {
      result: 'passed',
      commands,
      sources: sources.map((path) => ({
        path,
        sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
      })),
      scope:
        'JDK exact multipart byte stream; no credential, actual provider, microphone, Android APP UID or Keystore proof',
    },
    null,
    2,
  ) + '\n',
);
process.stdout.write(stdout);
