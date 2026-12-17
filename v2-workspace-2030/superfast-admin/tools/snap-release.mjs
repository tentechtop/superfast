import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, copyFile, lstat } from "node:fs/promises";
import { resolve, join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  SNAP_VERSION,
  SNAP_PACKAGE,
  SNAP_ORIGIN,
} from "../shared/snap-policy.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  snapRoot = join(root, "external-wallet/snap");
const json = async (p) => JSON.parse(await readFile(p, "utf8"));
const hash = (b) => createHash("sha256").update(b).digest("hex");
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
export function validateSnapManifest(manifest, pkg) {
  assert.equal(pkg.name, SNAP_PACKAGE);
  assert.equal(pkg.version, SNAP_VERSION);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.proposedName, "superfast Native Wallet");
  assert.equal(manifest.manifestVersion, "0.1");
  assert.equal(manifest.platformVersion, "12.1.0");
  assert.deepEqual(manifest.source.location.npm, {
    filePath: "dist/bundle.js",
    packageName: SNAP_PACKAGE,
    registry: "https://registry.npmjs.org/",
    iconPath: "images/icon.svg",
  });
  assert.deepEqual(manifest.initialPermissions, {
    snap_getBip32Entropy: [
      { path: ["m", "44'", "501'", "0'", "0'"], curve: "ed25519" },
    ],
    snap_dialog: {},
    snap_manageState: {},
    "endowment:rpc": { allowedOrigins: [SNAP_ORIGIN] },
  });
}
export async function manifestChecksum(directory, manifest) {
  if (directory instanceof URL) directory = fileURLToPath(directory);
  const clean = structuredClone(manifest);
  delete clean.source.shasum;
  const digest = (b) => createHash("sha256").update(b).digest();
  return createHash("sha256")
    .update(
      Buffer.concat([
        digest(await readFile(join(directory, "dist/bundle.js"))),
        digest(await readFile(join(directory, "images/icon.svg"))),
        digest(JSON.stringify(canonical(clean))),
      ]),
    )
    .digest("base64");
}
async function main() {
  const app = await json(join(root, "package.json"));
  let candidateName = process.argv
    .find((a) => a.startsWith("--candidate="))
    ?.slice(12);
  if (!candidateName && process.argv.includes("--verify")) {
    const active = await json(join(root, ".local/active-snap-candidate.json"));
    assert.equal(active.appVersion, app.version);
    candidateName = basename(dirname(active.preflight));
  }
  candidateName ||= "snap-candidate";
  const output = join(root, "release", app.version, candidateName),
    reportPath = join(output, "preflight.json");
  assert(/^snap-candidate(?:-[a-zA-Z0-9-]+)?$/.test(candidateName));
  if (process.argv.includes("--verify")) {
    const report = await json(reportPath);
    assert(report.localChecksPassed);
    assert.equal(hash(await readFile(report.archive)), report.archiveSHA256);
    for (const f of report.files)
      assert.equal(
        hash(await readFile(join(output, "package", f.path))),
        f.sha256,
      );
    if (process.argv.includes("--require-public-ready"))
      assert.equal(
        report.publicReleaseReady,
        true,
        "External release gates remain incomplete",
      );
    console.log(
      JSON.stringify({
        localChecksPassed: true,
        publicReleaseReady: report.publicReleaseReady,
        blockers: report.blockers,
      }),
    );
    return;
  }
  assert(process.env.npm_execpath, "Run npm run snap:prepare");
  const pkg = await json(join(snapRoot, "package.json")),
    manifest = await json(join(snapRoot, "snap.manifest.json")),
    metadata = await json(join(snapRoot, "release-metadata.json"));
  validateSnapManifest(manifest, pkg);
  assert.equal(
    pkg.private,
    true,
    "Workspace publication guard must remain enabled",
  );
  assert.equal(metadata.packageName, pkg.name);
  assert.equal(
    await manifestChecksum(snapRoot, manifest),
    manifest.source.shasum,
  );
  await mkdir(dirname(output), { recursive: true });
  await mkdir(output);
  const candidate = join(output, "package");
  await mkdir(candidate);
  const paths = [
    "dist/bundle.js",
    "snap.manifest.json",
    "images/icon.svg",
    "src/index.js",
    "shared/native-wallet.mjs",
    "tools/prepare-shared.cjs",
    "snap.config.js",
    "jest.config.cjs",
    "test/runtime.test.cjs",
    "README.md",
    "AUDIT.md",
  ];
  assert.equal(
    hash(await readFile(join(snapRoot, "shared/native-wallet.mjs"))),
    hash(await readFile(join(root, "shared/native-wallet.mjs"))),
  );
  for (const file of paths) {
    const source = join(snapRoot, file),
      info = await lstat(source);
    assert(info.isFile() && !info.isSymbolicLink());
    await mkdir(dirname(join(candidate, file)), { recursive: true });
    await copyFile(source, join(candidate, file));
  }
  const publishable = {
    ...pkg,
    private: false,
    publishConfig: {
      registry: "https://registry.npmjs.org/",
      access: "public",
    },
  };
  delete publishable.scripts.serve;
  if (metadata.repositoryURL) {
    const u = new URL(metadata.repositoryURL);
    assert(u.protocol === "https:" && !u.username && !u.password);
    publishable.repository = { type: "git", url: metadata.repositoryURL };
  }
  await writeFile(
    join(candidate, "package.json"),
    JSON.stringify(publishable, null, 2) + "\n",
  );
  await copyFile(
    join(snapRoot, "package-lock.json"),
    join(candidate, "npm-shrinkwrap.json"),
  );
  const packed = JSON.parse(
    execFileSync(
      process.execPath,
      [
        process.env.npm_execpath,
        "pack",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        output,
      ],
      { cwd: candidate, encoding: "utf8", windowsHide: true },
    ),
  )[0];
  const expected = [...paths, "package.json", "npm-shrinkwrap.json"].sort();
  assert.deepEqual(packed.files.map((f) => f.path).sort(), expected);
  const files = [];
  for (const path of expected)
    files.push({ path, sha256: hash(await readFile(join(candidate, path))) });
  const archive = join(output, packed.filename),
    bytes = await readFile(archive);
  assert.equal(
    packed.integrity,
    "sha512-" + createHash("sha512").update(bytes).digest("base64"),
  );
  const icon = await readFile(join(candidate, "images/icon.svg"), "utf8");
  assert(
    !/<script|onload|javascript:|https?:|xlink:href/i.test(
      icon.replace('xmlns="http://www.w3.org/2000/svg"', ""),
    ),
  );
  const blockers = [];
  for (const [field, label] of Object.entries({
    npmOwnershipConfirmed: "npm scope ownership",
    publicSourceURL: "public readable source",
    repositoryURL: "owner-confirmed repository",
    auditedCommit: "audited source revision",
    approvedAuditor: "approved third-party audit",
    auditReportURL: "public audit report",
    supportContact: "support contact",
    escalationContactConfirmed: "escalation contact",
    npmPublished: "exact npm version publication",
    allowlistedVersion: "MetaMask protected-permission allowlist approval",
  }))
    if (
      !metadata[field] ||
      (field === "allowlistedVersion" && metadata[field] !== pkg.version)
    )
      blockers.push({ field, required: label });
  const report = {
    schema: 1,
    appVersion: app.version,
    snapVersion: pkg.version,
    packageName: pkg.name,
    localChecksPassed: true,
    publicReleaseReady: false,
    notPublished: true,
    blockers,
    archive,
    archiveSHA256: hash(bytes),
    npmIntegrity: packed.integrity,
    npmSHA1: packed.shasum,
    manifestShasum: manifest.source.shasum,
    bundleSHA256: hash(await readFile(join(candidate, "dist/bundle.js"))),
    files,
    sourceAvailableInArchive: true,
    workspacePrivateGuard: true,
  };
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  await writeFile(
    join(root, ".local/active-snap-candidate.json"),
    JSON.stringify({ appVersion: app.version, preflight: reportPath }, null, 2),
  );
  await writeFile(
    join(output, "SHA256SUMS.txt"),
    report.archiveSHA256 + "  " + packed.filename + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
