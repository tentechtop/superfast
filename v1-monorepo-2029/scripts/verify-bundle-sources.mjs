import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [product, mapPath, bundlePath] = process.argv.slice(2);
if (!['wallet', 'admin'].includes(product) || !mapPath || !bundlePath)
  throw new Error('Pass wallet/admin, composed source map and generated Hermes bundle paths.');
if (statSync(mapPath).size > 30 * 1024 * 1024) throw new Error('Source map exceeds size limit.');
const mapBytes = readFileSync(mapPath);
const map = JSON.parse(mapBytes.toString('utf8'));
if (
  map.version !== 3 ||
  !Array.isArray(map.sources) ||
  !Array.isArray(map.sourcesContent) ||
  map.sources.length !== map.sourcesContent.length ||
  (map.sourceRoot !== undefined && typeof map.sourceRoot !== 'string')
)
  throw new Error('Expected composed source map with embedded original sources.');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const normalized = (content) => content.replace(/\r\n?/g, '\n');
const sources = new Map();
const assets = [];
for (let i = 0; i < map.sources.length; i++) {
  if (typeof map.sources[i] !== 'string') throw new Error('Invalid source map path.');
  const sourcePath = resolve(dirname(resolve(mapPath)), map.sourceRoot ?? '', map.sources[i]);
  const path = relative(workspace, sourcePath).split(sep).join('/');
  if (
    !['packages/', 'design-system/', `superfast-${product}/`].some((prefix) =>
      path.startsWith(prefix),
    ) ||
    path
      .split('/')
      .some((part) => ['node_modules', 'build', 'dist', '.gradle', '.cxx'].includes(part))
  )
    continue;
  if (typeof map.sourcesContent[i] !== 'string') throw new Error(`Missing source content: ${path}`);
  if (path.endsWith('.png')) {
    // Metro intentionally leaves binary asset sourcesContent empty. Compare
    // the actual copied resource, then let APK verification compare its pixels.
    if (map.sourcesContent[i] !== '') throw new Error(`Unexpected PNG source content: ${path}`);
    const local = relative(resolve(workspace, `superfast-${product}`), sourcePath)
      .split(sep)
      .join('/');
    if (!local.startsWith('assets/') || /@\d+(?:\.\d+)?x\.png$/.test(local))
      throw new Error(`Unsupported asset layout: ${path}`);
    const resourceName = local
      .slice(0, -4)
      .replaceAll('/', '_')
      .replace(/[^a-zA-Z0-9_]/g, '')
      .toLowerCase();
    const generatedPath = resolve(
      workspace,
      `superfast-${product}/android/app/build/generated/res/react/preview/drawable-mdpi/${resourceName}.png`,
    );
    const bytes = readFileSync(sourcePath);
    if (hash(bytes) !== hash(readFileSync(generatedPath)))
      throw new Error(`Stale bundled asset: ${path}`);
    if (assets.some((a) => a.resourceName === resourceName))
      throw new Error(`Duplicate asset resource: ${path}`);
    assets.push({ path, sha256: hash(bytes), bytes: bytes.length, resourceName });
    continue;
  }
  const current = normalized(readFileSync(sourcePath, 'utf8'));
  if (normalized(map.sourcesContent[i]) !== current)
    throw new Error(`Stale bundled source: ${path}`);
  if (sources.has(path)) throw new Error(`Duplicate workspace source: ${path}`);
  sources.set(path, hash(current));
}
for (const required of [
  `superfast-${product}/index.js`,
  `superfast-${product}/App.tsx`,
  'packages/wallet-ui/src/AppFrame.tsx',
  'design-system/studio-material.ts',
]) {
  if (!sources.has(required))
    throw new Error(`Missing required bundled workspace source: ${required}`);
}
console.log(
  JSON.stringify({
    result: 'passed',
    product,
    sourceMapSha256: hash(mapBytes),
    generatedBundleSha256: hash(readFileSync(bundlePath)),
    workspaceSources: [...sources]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, sha256]) => ({
        path,
        sha256,
      })),
    workspaceAssets: assets,
    scope:
      'Current source text against composed map, PNG originals against generated resources; APK asset pixel verification is a separate required package check; dependencies are separate',
  }),
);
