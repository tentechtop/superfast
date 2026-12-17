import fs from 'fs';
import path from 'path';
import { app } from 'electron';

// Evaluate before upstream stores: never open official Rabby or earlier preview data.
const argumentsWithDirectory = process.argv.filter((arg) => arg.startsWith('--superfast-data-dir='));
if (argumentsWithDirectory.length > 1) throw new Error('Only one superfast data directory is allowed');
const directory = argumentsWithDirectory.length
  ? argumentsWithDirectory[0].slice('--superfast-data-dir='.length)
  : app.isPackaged
    ? path.join(path.dirname(app.getPath('exe')), 'data')
    : path.join(app.getAppPath(), '.local', 'superfast-desktop', 'data');
if (!path.isAbsolute(directory)) throw new Error('superfast data directory must be absolute');
fs.mkdirSync(directory, { recursive: true });
const stat = fs.lstatSync(directory);
if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('superfast data directory cannot be a link');
const marker = path.join(directory, 'superfast-desktop-owner.json');
const owner = 'superfast-rabby-desktop-v1';
if (!fs.readdirSync(directory).length) {
  fs.writeFileSync(marker, JSON.stringify({ owner }), { flag: 'wx', mode: 0o600 });
} else {
  const markerStat = fs.lstatSync(marker);
  if (!markerStat.isFile() || markerStat.isSymbolicLink() || markerStat.size > 256 ||
      JSON.parse(fs.readFileSync(marker, 'utf8')).owner !== owner) {
    throw new Error('Existing directory does not belong to this superfast Desktop fork');
  }
}
fs.accessSync(directory, fs.constants.W_OK);
const canonical = fs.realpathSync(directory);
app.setName('superfast-wallet-desktop');
app.setAppUserModelId('org.superfast.wallet.desktop');
app.setPath('userData', canonical);
fs.mkdirSync(path.join(canonical, 'session'), { recursive: true });
fs.mkdirSync(path.join(canonical, 'local-crash-dumps'), { recursive: true });
app.setPath('sessionData', path.join(canonical, 'session'));
app.setPath('crashDumps', path.join(canonical, 'local-crash-dumps'));
