import assert from "node:assert/strict";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
const json = async (p) => JSON.parse(await readFile(p, "utf8"));
const hash = async (p) =>
  createHash("sha256")
    .update(await readFile(p))
    .digest("hex");
const version = (await json("package.json")).version;
const root = (
  await readFile(".local/active-snap-extension-e2e.txt", "utf8")
).trim();
const acceptance = await json(join(root, "actual-extension-acceptance.json"));
assert.equal(acceptance.appVersion, version);
assert(
  acceptance.complete &&
    acceptance.allOwnedNodesStoppedAndPortsReleased &&
    acceptance.missingHistoryTimestampIsUnknown,
);
assert.equal(acceptance.finalSubmitRequests, 1);
for (const c of ["connect", "transfer", "reject", "lock", "revoke", "regrant"])
  assert.equal(acceptance.cases[c].passed, true);
const windows = await json(`release/${version}/windows-x64/verification.json`),
  linux = await json(`release/${version}/linux-all/verification.json`),
  snap = await json(`release/${version}/snap-development/verification.json`);
for (const p of ["windows-x64", "linux-all"])
  assert.equal(
    (await json(`release/${version}/${p}/BUILD_STATUS.json`)).status,
    "verified",
  );
const artifacts = [
  ...windows.artifacts,
  ...linux.artifacts,
  { kind: "Snap development", path: snap.archive, sha256: snap.sha256 },
];
for (const a of artifacts) assert.equal(await hash(a.path), a.sha256);
assert.equal(acceptance.coreSHA256, windows.artifacts[0].coreSHA256);
assert.equal(acceptance.snapBundleSHA256, snap.bundleSHA256);
assert.equal(
  new Set([...windows.artifacts, ...linux.artifacts].map((a) => a.asarSHA256))
    .size,
  1,
);
const previous = await json("docs/delivery-preview14-wallet-20261025.json");
assert.equal(
  previous.core.quality.binary_sha256.toLowerCase(),
  acceptance.coreSHA256,
);
const before = await json(".local/snap-e2e-stability-before.json"),
  after = await json(".local/snap-e2e-stability-after.json");
assert(after.supervisorAlive);
assert.equal(before.supervisorPID, after.supervisorPID);
assert.equal(after.phase, "running");
const nodes = after.nodes.filter((n) => n.id !== "xiaomi-termux");
assert.equal(nodes.length, 4);
for (const n of nodes) {
  const old = before.nodes.find((o) => o.id === n.id);
  assert(old);
  assert.equal(old.pid, n.pid);
  assert.equal(n.processExited, false);
  assert(BigInt(n.finalizedHeight) > BigInt(old.finalizedHeight));
}
assert.equal(
  await hash(
    "release/0.2.0-preview.13/windows-x64/win-unpacked/resources/runtime/superfast-node.exe",
  ),
  after.windowsSHA256,
);
const productionAudit = (await json(".local/preview15-production-audit.json"))
    .metadata,
  testAudit = (await json(".local/preview15-extension-test-audit.json"))
    .metadata;
assert.equal(productionAudit.vulnerabilities.total, 0);
assert.equal(testAudit.vulnerabilities.total, 0);
const sources = [];
const paths = [
  "src/NativeAssets.tsx",
  "src/NativeAssets.test.tsx",
  "package.json",
  "package-lock.json",
  "tools/package-wallet-snap.mjs",
  "tools/snap-extension-delivery-report.mjs",
];
for (const f of await readdir("external-wallet/extension-e2e"))
  if (/\.(mjs|json|ps1|md)$/.test(f))
    paths.push("external-wallet/extension-e2e/" + f);
for (const path of paths) sources.push({ path, sha256: await hash(path) });
const report = {
  schema: 1,
  version,
  recordedAt: new Date().toISOString(),
  tests: {
    executedOn: "Windows x64",
    node: 49,
    reactDOM: 30,
    commands: [
      "npm ci",
      "npm run package:windows",
      "npm run package:linux",
      "node external-wallet/extension-e2e/run.mjs",
    ],
    powerShellPreparation:
      "AST checked; pinned archives were downloaded, hashed and extracted during actual environment preparation",
    productionAudit,
    testAudit,
  },
  acceptance,
  artifacts,
  snap,
  core: {
    changed: false,
    qualityRerun: false,
    matchingPriorQuality: previous.core.quality,
    windowsSHA256: acceptance.coreSHA256,
    linux: linux.artifacts.map((a) => ({ arch: a.arch, sha256: a.coreSHA256 })),
  },
  sources,
  stability: {
    sampleAt: after.lastSampleAt,
    phase: after.phase,
    supervisorPID: after.supervisorPID,
    supervisorAlive: after.supervisorAlive,
    nodes: nodes.map((n) => ({
      id: n.id,
      pid: n.pid,
      finalizedHeight: n.finalizedHeight,
    })),
    workload: after.workload,
    activeIssues: after.activeIssues,
    preview13CoreSHA256: after.windowsSHA256,
    allOriginalWindowsPIDsPreserved: true,
    loadBoundary:
      "Same-host builds/functional tests are not idle performance samples. Test nodes used GOMAXPROCS=2; Linux builds GOMAXPROCS=2 and GOFLAGS=-p=2.",
  },
  notExecuted: [
    "Regular MetaMask stable/allowlisting/publication or other wallets",
    "Actual browser restart, Linux extension or mobile interaction",
    "Windows installer/upgrade/uninstall and clean-machine desktop interaction",
    "Linux/arm64 graphical application runtime for preview.15",
    "WAN/NAT, performance/race or independent production security audit",
  ],
  noPushOrPublicRelease: true,
};
report.windowsExecutableResources = await json(".local/preview15-pe.json");
for (const resource of report.windowsExecutableResources) {
  assert.equal(resource.FileVersion, version);
  assert.equal(resource.ProductName, "superfast Node");
  assert.equal(resource.signature, "NotSigned");
}
for (const resource of report.windowsExecutableResources.slice(0, 2))
  assert.equal(resource.ProductVersion, version);
await writeFile(
  "docs/metamask-extension-acceptance-20261025.json",
  JSON.stringify(report, null, 2) + "\n",
);
const table = artifacts
  .map(
    (a) =>
      `| ${a.kind || "Linux " + a.arch} | ${a.path.slice(resolve("release", version).length + 1).replaceAll("\\", "/")} | ${a.sha256} |`,
  )
  .join("\n");
const section = `\n## 最终验收标识与包哈希\n\n最终新链：${acceptance.stage}。实际扩展签名交易：${acceptance.cases.transfer.signature}。${acceptance.startedAt}–${acceptance.finishedAt}（UTC，仅链/服务阶段）；六项实际场景通过，缺失时间显示未知，所属进程 EOF 停止与端口释放已复查。\n\n| 文件 | release/${version} 下路径 | SHA-256 |\n| --- | --- | --- |\n${table}\n\n四包 ASAR：${windows.artifacts[0].asarSHA256}；Windows 核心：${acceptance.coreSHA256}，与 preview.14 完整质量一致。两个 Linux 架构核心也与 preview.14 对应构建一致。各平台 verification.json / BUILD_STATUS.json 和 SHA256SUMS.txt 保留。\n\n稳定性最后快照 ${after.lastSampleAt}（UTC）：原四 Windows 节点 PID 保持，高度 ${nodes.map((n) => n.finalizedHeight).join("/")}，${after.workload.transactions} 笔负载交易、${after.workload.failures} 负载失败；手机既有故障保留，未停止或重启。\n`;
const doc = "docs/metamask-extension-acceptance-20261025.md",
  text = await readFile(doc, "utf8");
await writeFile(doc, text.split("\n## 最终验收标识与包哈希")[0] + section);
console.log(
  JSON.stringify(
    {
      version,
      stage: acceptance.stage,
      cases: Object.keys(acceptance.cases),
      artifacts: artifacts.map((a) => ({ path: a.path, sha256: a.sha256 })),
    },
    null,
    2,
  ),
);
