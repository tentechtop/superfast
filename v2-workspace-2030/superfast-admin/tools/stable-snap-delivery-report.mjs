import assert from "node:assert/strict";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
const json = async (p) => JSON.parse(await readFile(p, "utf8")),
  hash = async (p) =>
    createHash("sha256")
      .update(await readFile(p))
      .digest("hex");
const version = (await json("package.json")).version,
  root = (await readFile(".local/active-stable-snap-e2e.txt", "utf8")).trim(),
  dev = (await readFile(".local/active-snap-extension-e2e.txt", "utf8")).trim();
const pointer = await json(".local/active-snap-candidate.json"),
  candidate = await json(pointer.preflight),
  stable = await json(join(root, "stable-install-gate.json")),
  control = await json(join(root, "flask-npm-control.json")),
  reproduction = await json(join(root, "npm-reproduction-r2.json")),
  acceptance = await json(join(dev, "actual-extension-acceptance.json")),
  security = await json(join(root, "security-preflight.json"));
assert.equal(pointer.appVersion, version);
assert(
  candidate.localChecksPassed &&
    !candidate.publicReleaseReady &&
    candidate.notPublished,
);
assert(stable.complete && stable.ownedBrowserAndServerClosed);
assert.match(stable.npmCandidate.message, /not on the allowlist/i);
assert.equal(stable.npmCandidate.state, "rejected");
assert(
  stable.officialRegistry.signatureVerified &&
    stable.officialRegistry.replayedUnmodified,
);
assert(control.complete && control.ownedBrowserAndServerClosed);
assert.equal(control.npmCandidate.state, "resolved");
for (const x of [stable, control])
  assert.equal(x.fixtureArchiveSHA256, candidate.archiveSHA256);
assert(reproduction.complete && reproduction.byteIdenticalBundle);
assert.equal(reproduction.archiveSHA256, candidate.archiveSHA256);
assert.equal(reproduction.bundleSHA256, candidate.bundleSHA256);
assert.equal(acceptance.appVersion, version);
assert(acceptance.complete && acceptance.allOwnedNodesStoppedAndPortsReleased);
assert.equal(acceptance.finalSubmitRequests, 1);
assert.equal(acceptance.snapBundleSHA256, candidate.bundleSHA256);
for (const name of [
  "connect",
  "transfer",
  "reject",
  "lock",
  "revoke",
  "regrant",
])
  assert(acceptance.cases[name].passed);
const windows = await json(`release/${version}/windows-x64/verification.json`),
  linux = await json(`release/${version}/linux-all/verification.json`),
  snap = await json(`release/${version}/snap-development/verification.json`);
for (const dir of ["windows-x64", "linux-all"])
  assert.equal(
    (await json(`release/${version}/${dir}/BUILD_STATUS.json`)).status,
    "verified",
  );
assert.equal(windows.artifacts[0].coreSHA256, acceptance.coreSHA256);
assert.equal(snap.bundleSHA256, candidate.bundleSHA256);
assert.equal(
  new Set([...windows.artifacts, ...linux.artifacts].map((a) => a.asarSHA256))
    .size,
  1,
);
const artifacts = [
  ...windows.artifacts,
  ...linux.artifacts,
  { kind: "Snap development", path: snap.archive, sha256: snap.sha256 },
  {
    kind: "npm review candidate r2",
    path: candidate.archive,
    sha256: candidate.archiveSHA256,
  },
];
for (const a of artifacts) assert.equal(await hash(a.path), a.sha256);
const before = await json(".local/stable-snap-before.json"),
  after = await json(".local/stable-snap-after.json");
assert(after.supervisorAlive && after.phase === "running");
assert.equal(before.supervisorPID, after.supervisorPID);
const nodes = after.nodes.filter((n) => n.id !== "xiaomi-termux");
assert.equal(nodes.length, 4);
for (const node of nodes) {
  const old = before.nodes.find((n) => n.id === node.id);
  assert.equal(node.pid, old.pid);
  assert(!node.processExited);
  assert(BigInt(node.finalizedHeight) > BigInt(old.finalizedHeight));
}
assert.equal(
  await hash(
    "release/0.2.0-preview.13/windows-x64/win-unpacked/resources/runtime/superfast-node.exe",
  ),
  after.windowsSHA256,
);
assert.equal(security.dependencyAudit.production.total, 0);
assert.equal(security.dependencyAudit.all.high, 0);
assert.equal(security.dependencyAudit.all.critical, 0);
const adminAudit = (await json(".local/preview16-admin-production-audit.json"))
  .metadata;
assert.equal(adminAudit.vulnerabilities.total, 0);
const sources = [],
  paths = [
    "src/NativeAssets.tsx",
    "src/NativeAssets.test.tsx",
    "src/snap-adapter.ts",
    "src/snap-adapter.test.ts",
    "shared/snap-policy.mjs",
    "shared/snap-policy.d.mts",
    "shared/native-wallet.d.mts",
    "package.json",
    "package-lock.json",
    "server/snap-release.test.mjs",
    "tools/snap-release.mjs",
    "tools/package-wallet-snap.mjs",
    "tools/stable-snap-delivery-report.mjs",
  ];
for (const name of await readdir("external-wallet/extension-e2e"))
  if (/\.(mjs|json|ps1|md)$/.test(name))
    paths.push("external-wallet/extension-e2e/" + name);
for (const p of [
  "package.json",
  "package-lock.json",
  "snap.config.js",
  "snap.manifest.json",
  "src/index.js",
  "tools/prepare-shared.cjs",
  "tools/serve.cjs",
  "images/icon.svg",
  "release-metadata.json",
  "README.md",
  "AUDIT.md",
])
  paths.push("external-wallet/snap/" + p);
for (const path of paths) sources.push({ path, sha256: await hash(path) });
const prior = await json("docs/delivery-preview14-wallet-20261025.json");
assert.equal(
  prior.core.quality.binary_sha256.toLowerCase(),
  acceptance.coreSHA256,
);
const report = {
  schema: 1,
  version,
  snapVersion: candidate.snapVersion,
  recordedAt: new Date().toISOString(),
  outcome: {
    localImplementationAndAcceptanceComplete: true,
    regularMetaMaskUsable: false,
    publicReleaseReady: false,
    publicNpmPublished: false,
    allowlistApproved: false,
    thirdPartyAuditCompleted: false,
  },
  candidate,
  reproduction,
  stableExtensionGate: stable,
  flaskNpmControl: control,
  flaskActualChain: acceptance,
  security,
  tests: {
    executedOn: "Windows x64",
    node: 50,
    reactDOM: 39,
    officialSnapRuntime: 1,
    adminProductionAudit: adminAudit,
    publicReadinessRejection: await json(join(root, "public-ready-gate.json")),
    preparationScripts:
      "AST checked; equivalent archive/hash/extraction/signature steps executed during test setup",
  },
  core: {
    behaviorChanged: false,
    qualityRerun: false,
    matchingPriorQuality: prior.core.quality,
    windowsSHA256: acceptance.coreSHA256,
  },
  artifacts,
  windowsExecutableResources: await json(".local/preview16-pe.json"),
  sources,
  stability: {
    sampleAt: after.lastSampleAt,
    supervisorPID: after.supervisorPID,
    phase: after.phase,
    supervisorAlive: after.supervisorAlive,
    nodes: nodes.map((n) => ({
      id: n.id,
      pid: n.pid,
      finalizedHeight: n.finalizedHeight,
    })),
    workload: after.workload,
    activeIssues: after.activeIssues,
    preview13CoreSHA256: after.windowsSHA256,
    originalPIDsPreserved: true,
    loadBoundary:
      "Same-host compilation/scanning/regression periods are not idle performance samples. Acceptance Go nodes used GOMAXPROCS=2; Linux builds GOMAXPROCS=2 / GOFLAGS=-p=2.",
  },
  notExecuted: [
    "Public npm publication, public source upload, directory form or allowlist change",
    "Approved third-party audit and disposition of remaining development advisories",
    "Successful ordinary MetaMask installation/signing from the real public npm registry",
    "Browser restart/upgrade, Linux extension, mobile and Keyring account UI",
    "Windows installer/upgrade/uninstall and Linux/arm64 GUI runtime for preview.16",
    "Performance/race, WAN/NAT or production security audit",
  ],
  noPushOrPublicRelease: true,
};
await writeFile(
  "docs/metamask-stable-preflight-20261025.json",
  JSON.stringify(report, null, 2) + "\n",
);
const doc = "docs/metamask-stable-preflight-20261025.md",
  previous = await readFile(doc, "utf8"),
  table = artifacts
    .map(
      (a) =>
        `| ${a.kind || "Linux " + a.arch} | ${a.path.slice(resolve("release", version).length + 1).replaceAll("\\", "/")} | ${a.sha256} |`,
    )
    .join("\n");
const section = `\n## 最终证据与交付文件\n\n真实 Flask 新链：${acceptance.stage}；最终交易：${acceptance.cases.transfer.signature}。普通稳定版和 Flask 对照的同一 r2 归档 SHA-256：${candidate.archiveSHA256}；重建 bundle：${candidate.bundleSHA256}；清单聚合：${candidate.manifestShasum}。\n\n| 文件 | release/${version} 下路径 | SHA-256 |\n| --- | --- | --- |\n${table}\n\n四个桌面包 ASAR 一致：${windows.artifacts[0].asarSHA256}；Windows 核心：${acceptance.coreSHA256}。两个 Linux 核心也保持对应 preview.15/14 哈希。Setup/Portable 版本资源为 ${version}，均未签名、未执行。旧 snap-candidate/r1 供失败/变更追踪，最终交付以 snap-candidate-r2 为准。\n\n最后稳定性快照 ${after.lastSampleAt}（UTC）：原 PID ${nodes.map((n) => n.pid).join("/")} 保持，高度 ${nodes.map((n) => n.finalizedHeight).join("/")}；${after.workload.transactions} 笔负载交易、${after.workload.failures} 负载失败。原手机断连保留。本轮浏览器/服务/验收节点均已关闭、端口释放，无推送或公开发布。\n`;
await writeFile(doc, previous.split("\n## 最终证据与交付文件")[0] + section);
console.log(
  JSON.stringify(
    {
      version,
      stableGate: stable.npmCandidate.message,
      flaskControl: control.complete,
      flaskChain: acceptance.complete,
      publicReleaseReady: false,
      artifacts: artifacts.map((a) => ({ path: a.path, sha256: a.sha256 })),
    },
    null,
    2,
  ),
);
