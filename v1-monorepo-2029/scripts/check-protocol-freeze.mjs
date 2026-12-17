import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const results = new Set(['passed', 'failed', 'not_run', 'interrupted']);
const domainIds = Array.from({ length: 8 }, (_, index) => `F${index + 1}`);
const sha = (text) => createHash('sha256').update(text).digest('hex');
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

// A registry may reference only files inside the checkout, including through symlinks.
function localFile(root, path) {
  requireValue(
    typeof path === 'string' &&
      path.length > 0 &&
      !path.includes('\\') &&
      !/^[A-Za-z]:/.test(path) &&
      !isAbsolute(path) &&
      path.split('/').every((part) => part && part !== '.' && part !== '..'),
    `Invalid repository path: ${path}`,
  );
  const absolute = realpathSync(resolve(root, path));
  const inside = relative(realpathSync(root), absolute);
  requireValue(
    inside && !inside.startsWith(`..`) && !isAbsolute(inside) && statSync(absolute).isFile(),
    `Reference escapes checkout or is not a file: ${path}`,
  );
  return absolute;
}

export function textDigest(root, path) {
  const bytes = readFileSync(localFile(root, path));
  const text = bytes.toString('utf8');
  requireValue(!bytes.includes(0) && Buffer.from(text, 'utf8').equals(bytes), `Not UTF-8: ${path}`);
  return sha(text.replaceAll('\r\n', '\n'));
}

// Structural consistency and release readiness are deliberately separate results.
// This checks recorded evidence; it never supplies scientific or professional approval.
export function validateFreeze(root, manifest) {
  requireValue(manifest.schemaVersion === 1 && manifest.packageId === 'M0.04', 'Unknown registry');
  requireValue(['in_progress', 'frozen'].includes(manifest.status), 'Invalid registry status');
  requireValue(Array.isArray(manifest.domains) && manifest.domains.length === 8, 'Require F1-F8');
  const domains = new Map();
  for (const domain of manifest.domains) {
    requireValue(
      domainIds.includes(domain.id) && !domains.has(domain.id),
      'Duplicate/unknown domain',
    );
    requireValue(
      ['planned', 'draft', 'frozen'].includes(domain.status),
      `Invalid ${domain.id} status`,
    );
    domains.set(domain.id, domain);
  }
  const openItems = new Map();
  requireValue(Array.isArray(manifest.openItems), 'Missing open items');
  for (const item of manifest.openItems) {
    requireValue(
      item.id &&
        !openItems.has(item.id) &&
        domains.has(item.domain) &&
        ['open', 'closed'].includes(item.status) &&
        typeof item.blocking === 'boolean',
      `Invalid open item: ${item.id}`,
    );
    openItems.set(item.id, item);
  }
  const pending = [];
  const artifacts = [];
  const paths = new Set();
  const referencedItems = new Set();
  function evidence(check, label, professional = false) {
    requireValue(check && results.has(check.result), `Invalid evidence result: ${label}`);
    if (check.report !== null) localFile(root, check.report);
    if (check.result === 'passed') {
      requireValue(typeof check.report === 'string', `Passed evidence has no report: ${label}`);
      if (professional)
        requireValue(
          typeof check.reviewer === 'string' && check.reviewer.trim(),
          `No reviewer: ${label}`,
        );
    } else pending.push(`${label}: ${check.result}`);
  }
  for (const domain of domains.values()) {
    for (const key of ['dependsOn', 'integrationRequired', 'artifacts', 'openItems'])
      requireValue(Array.isArray(domain[key]), `Missing ${domain.id}.${key}`);
    for (const id of [...domain.dependsOn, ...domain.integrationRequired])
      requireValue(domains.has(id) && id !== domain.id, `Invalid ${domain.id} dependency: ${id}`);
    for (const id of domain.openItems) {
      const item = openItems.get(id);
      requireValue(
        item?.domain === domain.id && !referencedItems.has(id),
        `Invalid item reference: ${id}`,
      );
      referencedItems.add(id);
      if (item.blocking && item.status !== 'closed') pending.push(`${id}: open`);
    }
    for (const artifact of domain.artifacts) {
      requireValue(
        !paths.has(artifact.path) && artifact.version,
        `Duplicate/unversioned artifact: ${artifact.path}`,
      );
      paths.add(artifact.path);
      requireValue(
        ['draft', 'frozen'].includes(artifact.status),
        `Invalid artifact status: ${artifact.path}`,
      );
      requireValue(/^[a-f0-9]{64}$/.test(artifact.sha256), `Invalid digest: ${artifact.path}`);
      requireValue(
        textDigest(root, artifact.path) === artifact.sha256,
        `Artifact drift: ${artifact.path}`,
      );
      artifacts.push({ path: artifact.path, sha256: artifact.sha256 });
    }
    evidence(domain.modelCheck, `${domain.id}.modelCheck`);
    evidence(domain.professionalReview, `${domain.id}.professionalReview`, true);
    if (domain.status !== 'frozen') pending.push(`${domain.id}: ${domain.status}`);
    else {
      requireValue(domain.artifacts.length > 0, `Frozen ${domain.id} has no artifacts`);
      requireValue(
        domain.artifacts.every((a) => a.status === 'frozen'),
        `Frozen ${domain.id} has draft artifacts`,
      );
      requireValue(
        domain.modelCheck.result === 'passed' && domain.professionalReview.result === 'passed',
        `Frozen ${domain.id} has incomplete evidence`,
      );
      requireValue(
        domain.openItems.every(
          (id) => !openItems.get(id).blocking || openItems.get(id).status === 'closed',
        ),
        `Frozen ${domain.id} has blocking items`,
      );
      requireValue(
        [...domain.dependsOn, ...domain.integrationRequired].every(
          (id) => domains.get(id).status === 'frozen',
        ),
        `Frozen ${domain.id} has unfinished integration`,
      );
    }
  }
  requireValue(referencedItems.size === openItems.size, 'Unreferenced open items');
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    requireValue(!visiting.has(id), `Dependency cycle: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    domains.get(id).dependsOn.forEach(visit);
    visiting.delete(id);
    visited.add(id);
  }
  domainIds.forEach(visit);
  requireValue(
    manifest.checks && Object.keys(manifest.checks).length > 0,
    'Missing package checks',
  );
  for (const key of ['artifactConsistency', 'model', 'crossPlatformVectors', 'professionalReview'])
    requireValue(Object.hasOwn(manifest.checks, key), `Missing required package check: ${key}`);
  for (const [label, check] of Object.entries(manifest.checks)) evidence(check, `checks.${label}`);
  if (manifest.status === 'frozen')
    requireValue(pending.length === 0, 'Frozen registry has pending checks');
  return {
    result: 'passed',
    ready: pending.length === 0 && manifest.status === 'frozen',
    scope:
      'Registry structure, local references and LF digests only; no model execution or review approval',
    artifacts,
    pending,
  };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    requireValue(
      process.argv.slice(2).every((arg) => arg === '--require-frozen'),
      'Unknown argument',
    );
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'docs/protocol-freeze/manifest.json'), 'utf8'),
    );
    const report = validateFreeze(root, manifest);
    console.log(JSON.stringify(report, null, 2));
    if (process.argv.includes('--require-frozen') && !report.ready) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ result: 'failed', error: error.message }));
    process.exitCode = 1;
  }
}
