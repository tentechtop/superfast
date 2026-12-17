const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
process.chdir(root);
process.env.MANIFEST_TYPE = 'chrome-mv2';
process.env.NODE_ENV = 'production';
for (const key of ['sourcemap', 'SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT', 'ETHERSCAN_KEY', 'MOBILE_SAFE_API_KEY']) delete process.env[key];
for (const [script, ...args] of [
  ['scripts/make-theme.js'],
  ['node_modules/webpack/bin/webpack.js', '--config', 'build/webpack.superfast.config.cjs'],
]) {
  const result = spawnSync(process.execPath, ['--max-old-space-size=12288', script, ...args], {
    cwd: root, stdio: 'inherit', shell: false, windowsHide: true, env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
