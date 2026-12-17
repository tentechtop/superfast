import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
function walk(path) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = resolve(path, entry.name);
    if (entry.isDirectory()) walk(child);
    else if (['.ts', '.tsx', '.go'].includes(extname(child))) files.push(child);
  }
}
walk(resolve(root, 'packages'));
walk(resolve(root, 'superfas-node/cmd'));
walk(resolve(root, 'superfas-node/internal'));
files.push(resolve(root, 'superfast-wallet/App.tsx'), resolve(root, 'superfast-admin/App.tsx'));
const graph = new Map();
function sourcePath(base) {
  return [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')].find(
    (candidate) => existsSync(candidate) && ['.ts', '.tsx'].includes(extname(candidate)),
  );
}
for (const path of files) {
  const text = readFileSync(path, 'utf8');
  if (
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/.test(text)
  )
    throw new Error(`Secret pattern in ${path}`);
  if (path.endsWith('.go')) continue;
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const imports = source.statements
    .filter(ts.isImportDeclaration)
    .map((node) => node.moduleSpecifier.text);
  const edges = [];
  for (const name of imports) {
    if (
      path.includes(`${resolve(root, 'packages/node-client')}`) &&
      (name === 'react-native' || name === '@superfast/wallet-ui')
    )
      throw new Error('Transport client must not depend on UI');
    const target = name.startsWith('.')
      ? sourcePath(resolve(dirname(path), name))
      : name === '@superfast/node-client'
        ? sourcePath(resolve(root, 'packages/node-client/src/index'))
        : name === '@superfast/wallet-ui'
          ? sourcePath(resolve(root, 'packages/wallet-ui/src/index'))
          : undefined;
    if (target) edges.push(target);
  }
  graph.set(path, edges);
}
const active = new Set();
const done = new Set();
function visit(path) {
  if (active.has(path)) throw new Error(`Import cycle: ${path}`);
  if (done.has(path)) return;
  active.add(path);
  for (const child of graph.get(path) ?? []) visit(child);
  active.delete(path);
  done.add(path);
}
for (const path of graph.keys()) visit(path);
console.log('Foundation import graph, client boundary and known secret patterns checked.');
