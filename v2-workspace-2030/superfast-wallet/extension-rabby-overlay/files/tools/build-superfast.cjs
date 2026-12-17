const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js >= 24 required');
process.chdir(root);
process.env.MANIFEST_TYPE = 'chrome-mv3';
delete process.env.ETHERSCAN_KEY;
delete process.env.RABBY_SENTRY_DSN;
for (const [script, ...args] of [
  ['build/clean.js'],
  ['scripts/make-theme.js'],
  ['node_modules/webpack/bin/webpack.js', '--config', 'build/webpack.superfast.config.cjs'],
  ['tools/verify-superfast-build.cjs'],
]) {
  const result = spawnSync(process.execPath, ['--max-old-space-size=12288', script, ...args], {
    cwd: root, stdio: 'inherit', shell: false, windowsHide: true, env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
