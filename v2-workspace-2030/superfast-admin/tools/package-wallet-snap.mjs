import assert from "node:assert/strict";
import { readFile, mkdir, copyFile, writeFile, lstat } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { manifestChecksum } from "./snap-release.mjs";
const root = resolve("."),
  pkg = JSON.parse(await readFile("package.json", "utf8")),
  snapRoot = "external-wallet/snap";
const [revision = ""] = process.argv.slice(2);
assert(
  /^(r[1-9][0-9]*)?$/.test(revision),
  "Optional revision must be r1, r2, ...",
);
const suffix = revision ? "-" + revision : "";
const files = [
  "shared/native-wallet.mjs",
  "shared/native-wallet-vectors.json",
  "docs/native-wallet-guide.md",
  "docs/security-contract-acceptance-20261025.md",
  "docs/metamask-stable-preflight-20261025.md",
  "docs/metamask-directory-submission-draft.md",
  ...[
    "package.json",
    "package-lock.json",
    "snap.config.js",
    "snap.manifest.json",
    "images/icon.svg",
    "README.md",
    "AUDIT.md",
    "jest.config.cjs",
    "src/index.js",
    "shared/native-wallet.mjs",
    "test/runtime.test.cjs",
    "tools/prepare-shared.cjs",
    "tools/serve.cjs",
    "dist/bundle.js",
  ].map((p) => snapRoot + "/" + p),
];
const manifest = JSON.parse(
    await readFile(snapRoot + "/snap.manifest.json", "utf8"),
  ),
  bundle = await readFile(snapRoot + "/dist/bundle.js");
// Current Snaps shasum covers sorted file hashes, including the canonical
// manifest with source.shasum omitted. It is not the bundle's raw SHA-256.
const snapChecksum = await manifestChecksum(resolve(snapRoot), manifest);
assert.equal(snapChecksum, manifest.source.shasum);
const scratch = resolve(".local", `snap-delivery-${pkg.version}${suffix}`),
  output = resolve("release", pkg.version, "snap-development" + suffix);
await mkdir(scratch);
await mkdir(output);
const sources = [];
for (const file of files) {
  const info = await lstat(file);
  assert(info.isFile() && !info.isSymbolicLink());
  const target = join(scratch, file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(file, target);
  sources.push({
    path: file,
    sha256: createHash("sha256")
      .update(await readFile(file))
      .digest("hex"),
  });
}
await writeFile(
  join(scratch, "README.txt"),
  "Local development only. See docs/native-wallet-guide.md. Keep shared/ and external-wallet/snap/ adjacent. In external-wallet/snap run npm ci --ignore-scripts, npm run build, npm test, npm run serve. Not published or allowlisted. Only public, synthetic test fixtures are included. Never import a real funded wallet into a development profile.\n",
);
const archive = join(
    output,
    `superfast-Native-Snap-${manifest.version}-${pkg.version}-development${suffix}.zip`,
  ),
  seven = resolve("node_modules/electron-winstaller/vendor/7z-x64.exe");
execFileSync(
  seven,
  [
    "a",
    "-tzip",
    archive,
    "shared",
    "external-wallet",
    "docs",
    "README.txt",
    "-bso0",
  ],
  { cwd: scratch, windowsHide: true },
);
execFileSync(seven, ["t", archive, "-bso0"], { windowsHide: true });
const verification = {
  version: pkg.version,
  snapVersion: manifest.version,
  developmentOnly: true,
  manifestShasum: manifest.source.shasum,
  bundleSHA256: createHash("sha256").update(bundle).digest("hex"),
  archive,
  sha256: createHash("sha256")
    .update(await readFile(archive))
    .digest("hex"),
  sources,
  noGeneratedIdentityOrRuntimeData: true,
};
await writeFile(
  join(output, "verification.json"),
  JSON.stringify(verification, null, 2),
);
await writeFile(
  join(output, "SHA256SUMS.txt"),
  verification.sha256 + "  " + archive.split(/[\\/]/).at(-1) + "\n",
);
console.log(JSON.stringify(verification, null, 2));
