import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, Platform, Arch } from 'electron-builder';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(packageJson.version)) throw new Error('无效的打包版本。');
if (process.platform !== 'win32') throw new Error('Windows 分发验证必须在 Windows 主机执行。');
if (process.argv.slice(2).some(arg => arg !== '--dir')) throw new Error('未知的打包参数。');
// No publishing, signing credential discovery or upstream update channel.
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
await build({
  projectDir: root,
  targets: Platform.WINDOWS.createTarget(process.argv.includes('--dir') ? ['dir'] : ['nsis'], Arch.x64),
  publish: 'never',
  config: {
    appId: 'org.superfast.wallet.windows',
    productName: 'superfast Wallet Preview',
    directories: { output: 'release/' + packageJson.version },
    asar: true,
    files: [
      'dist/main.mjs', 'dist/preload.cjs', 'dist/policy.mjs', 'dist/rpc.mjs', 'dist/extension.mjs', 'dist/WalletService.mjs',
      'dist/ui/index.html', 'dist/ui/app.js', 'dist/ui/wallet.js', 'dist/ui/style.css', 'dist/build-manifest.json',
      'package.json', 'UPSTREAM.json', 'licenses/**/*', 'THIRD_PARTY_NOTICES.md',
    ],
    extraMetadata: { main: 'dist/main.mjs' },
    win: { target: [{ target: 'nsis', arch: ['x64'] }], signExecutable: false },
    nsis: { oneClick: false, allowToChangeInstallationDirectory: true, deleteAppDataOnUninstall: false },
    artifactName: 'superfast-wallet-windows-${version}-${arch}.${ext}',
    publish: null,
    npmRebuild: false,
  },
});

