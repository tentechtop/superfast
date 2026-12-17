const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const phase = process.argv[2] === 'entry-guard' ? '.entry-guard' : '';
const root = process.cwd(), dir = __dirname, output = path.join(root, '.build/admin-observation-integration-2026-10-16' + phase);
fs.mkdirSync(output, { recursive: true });
const commands = [
  ['typecheck', process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit'], root],
  ['changed-lint', process.execPath, ['node_modules/eslint/bin/eslint.js', 'superfast-admin/App.tsx'], root],
  ['Metro', process.execPath, [path.join(root, 'node_modules/react-native/cli.js'), 'bundle', '--platform', 'android', '--dev', 'false', '--entry-file', 'index.js', '--bundle-output', path.join(output, 'index.android.bundle'), '--sourcemap-output', path.join(output, 'index.android.bundle.map'), '--assets-dest', path.join(output, 'assets'), '--max-workers', '2'], path.join(root, 'superfast-admin')],
  ['Hermes', path.join(root, 'node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe'), ['-O', '-emit-binary', '-out', path.join(output, 'index.android.hbc'), path.join(output, 'index.android.bundle')], root],
];
const results = [];
for (const [name, program, args, cwd] of commands) {
  const r = spawnSync(program, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  fs.writeFileSync(path.join(dir, name + phase + '.raw.txt'), (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error) : ''));
  results.push({ name, program, args, cwd, exitCode: r.status, error: r.error?.message });
  fs.writeFileSync(path.join(dir, 'rn-commands' + phase + '.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(name + ': ' + r.status);
  if (r.status !== 0) process.exit(1);
}
