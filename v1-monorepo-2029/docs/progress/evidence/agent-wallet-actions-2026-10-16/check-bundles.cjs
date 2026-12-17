const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const root = process.cwd(), dir = __dirname, suffix = process.argv[2] === 'final' ? '.final' : '';
const files = ['agentWork.ts','AiChatPanel.tsx','AgentWalletApp.tsx','AgentWorkPanel.tsx','index.ts','agentWalletActions.ts','AgentWalletActionCards.tsx'].map(n => 'packages/wallet-ui/src/' + n);
const results = [];
function run(name, program, args, cwd = root) {
  const log = dir + '/' + name + suffix + '.raw.txt';
  if (fs.existsSync(log)) throw Error('refusing to overwrite ' + log);
  const r = spawnSync(program, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 24*1024*1024 });
  fs.writeFileSync(log, (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error) : ''));
  results.push({ name, program, args, cwd, exitCode: r.status, error: r.error?.message });
  fs.writeFileSync(dir + '/rn-commands' + suffix + '.json', JSON.stringify(results, null, 2) + '\n');
  console.log(name + ': ' + r.status);
  if (r.status !== 0) process.exit(1);
}
run('changed-lint', process.execPath, ['node_modules/eslint/bin/eslint.js', ...files]);
for (const product of ['wallet', 'admin']) {
  const output = path.join(root, '.build/agent-wallet-actions-2026-10-16' + suffix + '/' + product);
  fs.mkdirSync(output, { recursive: true });
  run(product + '-Metro', process.execPath, [path.join(root, 'node_modules/react-native/cli.js'), 'bundle', '--platform', 'android', '--dev', 'false', '--entry-file', 'index.js', '--bundle-output', output+'/index.android.bundle', '--sourcemap-output', output+'/index.android.bundle.map', '--assets-dest', output+'/assets', '--max-workers', '2'], path.join(root, 'superfast-'+product));
  run(product + '-Hermes', path.join(root, 'node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe'), ['-O','-emit-binary','-out',output+'/index.android.hbc',output+'/index.android.bundle']);
}
