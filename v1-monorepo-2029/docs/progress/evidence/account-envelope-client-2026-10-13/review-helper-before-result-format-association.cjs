// One read-only association of saved outputs/source/provider/ELF. No execution of code under review.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/account-envelope-client-2026-10-13';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const bind = (path) => { const bytes = fs.readFileSync(path); return { path, bytes: bytes.length, rawSha256: sha(bytes) }; };
const json = (name) => JSON.parse(fs.readFileSync(`${dir}/${name}`));
const linux = json('linux-interop.json'), formal = json('formal-validation.json'), sourceReview = json('source-review.json');
assert.equal(linux.result, 'passed'); assert.equal(linux.actualExitCode, 0); assert.equal(linux.sourceStable, true);
assert.equal(linux.commands.length, 13);
assert.equal(linux.commands.filter((command) => command.actualExitCode === 0).length, 9);
assert.equal(linux.commands.filter((command) => command.actualExitCode === 1).length, 4);
const raw = [];
for (const report of [formal, linux]) {
  for (const command of report.commands) {
    assert.equal(command.actualExitCode, command.expectedExitCode ?? 0);
    for (const stream of ['stdout', 'stderr']) {
      const actual = bind(command[stream].path);
      assert.equal(actual.rawSha256, command[stream].rawSha256); assert.equal(actual.bytes, command[stream].bytes);
      raw.push(actual);
    }
  }
}
for (const source of sourceReview.bindings) assert.equal(bind(source.path).rawSha256, source.rawSha256);
for (const source of linux.sourceBindings) {
  assert.equal(sha(Buffer.from(fs.readFileSync(source.path, 'utf8').replace(/\r\n/g, '\n'))), source.sha256LF);
}
const packetPath = `${dir}/client-packets.json`, packets = json('client-packets.json');
const actualCommand = linux.commands.find((command) => command.id === 'actual-packets');
assert.equal(bind(packetPath).rawSha256, actualCommand.input.rawSha256);
assert.equal(bind(packetPath).bytes, actualCommand.input.bytes);
assert.equal(actualCommand.command[0], 'wsl.exe');
assert.equal(actualCommand.command[2], 'Ubuntu-22.04');
const resultPath = `${dir}/go-result.json`, result = json('go-result.json');
assert.equal(bind(resultPath).rawSha256, actualCommand.stdout.rawSha256);
assert.equal(result.format, 'superfast.f8.account-envelope-client-go-result.v1');
for (const name of ['acceptedTransaction', 'fundsAuthorized', 'applied']) assert.equal(result[name], false);
assert.equal(result.results.length, 60); assert.equal(packets.packets.length, 60);
const fixtures = JSON.parse(fs.readFileSync('tests/vectors/transactions/account-proof-v0.1.json')).verifyCases;
const association = result.results.map((actual, index) => {
  const packet = packets.packets[index], fixture = fixtures[index];
  assert.equal(actual.caseID, packet.caseID); assert.equal(actual.caseID, fixture.id);
  assert.equal(packet.envelopeHex, fixture.envelopeHex); assert.equal(actual.actualCode, packet.expectedGoCode);
  assert.equal(actual.actualCode, fixture.expectedCode); assert.equal(actual.cryptographicMatch, fixture.expectedCode === 'OK');
  if (actual.cryptographicMatch) {
    for (const name of ['publicKeyHex', 'addressHex', 'signingDigestHex', 'candidateTxIDHex']) assert.equal(actual[name], fixture.expected[name]);
  } else {
    for (const name of ['publicKeyHex', 'addressHex', 'signingDigestHex', 'candidateTxIDHex']) assert.equal(actual[name], undefined);
  }
  return { caseID: actual.caseID, origin: packet.origin, actualCode: actual.actualCode, cryptographicMatch: actual.cryptographicMatch, completePublicExpectedResultMatched: true };
});
const encoded = association.filter((entry) => entry.origin === 'client-encoded');
assert.equal(encoded.length, 22); assert.equal(association.filter((entry) => entry.cryptographicMatch).length, 5);
assert.equal(encoded.filter((entry) => !entry.cryptographicMatch).length, 17);
assert.equal(encoded.filter((entry) => entry.actualCode === 'RECOVERY').length, 1);
assert.equal(encoded.filter((entry) => entry.actualCode === 'SIGNER_MISMATCH').length, 16);
const alteredPath = `${dir}/expectations-not-authority-input.json`, altered = json('expectations-not-authority-input.json');
const alteredCommand = linux.commands.find((command) => command.id === 'expectations-not-authority');
assert.equal(bind(alteredPath).rawSha256, alteredCommand.input.rawSha256);
assert.equal(altered.packets.length, packets.packets.length);
for (let index = 0; index < altered.packets.length; index++) {
  assert.equal(altered.packets[index].expectedGoCode, 'OK');
  for (const name of ['caseID', 'envelopeHex', 'maxEnvelopeBytes', 'origin']) assert.equal(altered.packets[index][name], packets.packets[index][name]);
}
assert.equal(alteredCommand.stdout.rawSha256, actualCommand.stdout.rawSha256);
assert.equal(linux.expectationsIgnored, true);
const refusedInputs = [
  ['wrong-format', 'wrong-format-input.json'], ['duplicate-case', 'duplicate-case-input.json'],
  ['invalid-hex', 'invalid-hex-input.json'], ['input-budget', 'over-budget-input.raw'],
].map(([id, name]) => {
  const command = linux.commands.find((entry) => entry.id === id), input = bind(`${dir}/${name}`);
  assert.equal(input.rawSha256, command.input.rawSha256); assert.equal(input.bytes, command.input.bytes);
  assert.equal(command.actualExitCode, 1); assert.equal(command.expectedExitCode, 1); assert.equal(command.stdout.bytes, 0);
  const stderr = fs.readFileSync(command.stderr.path, 'utf8');
  assert.ok(stderr.includes('account-envelope-interop: INPUT_OR_VERIFIER_REFUSAL'));
  return { id, input, actualExitCode: 1, expectedExitCode: 1, stdoutEmpty: true, fixedProgramRefusalPresent: true };
});
assert.equal(refusedInputs.find((entry) => entry.id === 'input-budget').input.bytes, 1048577);
const binary = bind(linux.binary.path), elf = fs.readFileSync(linux.binary.path);
assert.equal(binary.rawSha256, linux.binary.rawSha256); assert.equal(binary.bytes, linux.binary.bytes);
assert.deepEqual([...elf.subarray(0, 4)], [0x7f, 0x45, 0x4c, 0x46]); assert.equal(elf[4], 2); assert.equal(elf[5], 1); assert.equal(elf.readUInt16LE(18), 62);
const buildCommand = linux.commands.find((command) => command.id === 'build-info');
const buildInfo = fs.readFileSync(buildCommand.stdout.path, 'utf8');
assert.equal(buildInfo, linux.buildInfo);
for (const text of ['go1.24.6', 'GOOS=linux', 'GOARCH=amd64', 'CGO_ENABLED=0', 'superfast.local/node/account-envelope-interop', 'github.com/decred/dcrd/dcrec/secp256k1/v4\tv4.4.0', 'golang.org/x/crypto\tv0.33.0']) assert.ok(buildInfo.includes(text));
assert.ok(fs.readFileSync(linux.commands.find((command) => command.id === 'uname').stdout.path, 'utf8').includes('x86_64'));
function parseSequence(text) {
  const out = []; let start = -1, depth = 0, quoted = false, escaped = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; continue; }
    if (char === '"') quoted = true;
    else if (char === '{') { if (depth++ === 0) start = index; }
    else if (char === '}') { if (--depth === 0) out.push(JSON.parse(text.slice(start, index + 1))); }
  }
  assert.equal(depth, 0); assert.equal(quoted, false); return out;
}
const deps = parseSequence(fs.readFileSync(linux.commands.find((command) => command.id === 'dependencies').stdout.path, 'utf8'));
const providerFiles = [];
for (const loaded of linux.loadedPackages) {
  const recorded = deps.find((entry) => entry.ImportPath === loaded.importPath);
  assert.ok(recorded); assert.equal(recorded.Dir, loaded.dir);
  assert.deepEqual(recorded.Module, loaded.module);
  const actualFileNames = [...(recorded.GoFiles ?? []), ...(recorded.CgoFiles ?? []), ...(recorded.SFiles ?? [])].sort();
  const loadedFileNames = loaded.files.map((file) => file.path.replaceAll('\\', '/').split('/').at(-1)).sort();
  assert.deepEqual(loadedFileNames, actualFileNames);
  for (const file of loaded.files) {
    const current = bind(file.path); assert.equal(current.rawSha256, file.rawSha256); assert.equal(current.bytes, file.bytes);
    providerFiles.push(current);
  }
}
const additionalSources = [bind('tests/protocol/account-envelope-client/check-go.cjs'), bind('.github/workflows/foundation.yml')];
const checkerFirst = json('check-go-first-observation.json');
const checkerSnapshot = bind(`${dir}/check-go-first.snapshot`);
assert.equal(checkerSnapshot.rawSha256, checkerFirst.sourceRawSha256);
assert.equal(checkerFirst.observedToolExitCode, 1);
const oldChecker = fs.readFileSync(checkerSnapshot.path, 'utf8');
const currentChecker = fs.readFileSync(additionalSources[0].path, 'utf8');
assert.equal(oldChecker.replace("'not_run'", "'not_attempted'"), currentChecker);
const workflow = fs.readFileSync(additionalSources[1].path, 'utf8');
assert.ok(workflow.includes("os: [ubuntu-latest]"));
assert.ok(workflow.includes("if: runner.os == 'Linux'"));
assert.ok(workflow.includes('go -C tests/protocol/account-envelope-interop run . < .build/account-envelope-client-packets.json'));
assert.ok(workflow.includes('node tests/protocol/account-envelope-client/check-go.cjs .build/account-envelope-client-packets.json .build/account-envelope-client-go-result.json'));
const report = {
  format: 'superfast.account-envelope-client.engineering-review.v1', reviewedAt: new Date().toISOString(), reviewer: '/root/native_review_lifecycle_review',
  status: 'passed_for_candidate_interop', professionalApproval: false, unresolvedFindings: [],
  scope: 'One independent read-only engineering association of current new wallet codec actual TS packets, existing isolated Go recovery verifier, Linux ELF/provider/source/raw and complete public expected results. No new suite, Go/Python run, build, APK or device operation by reviewer.',
  sourceReviewPreserved: bind(`${dir}/source-review.json`), sourceBindings: sourceReview.bindings, sourceBindingDigest: sourceReview.sha256LFBindingDigest,
  additionalCiSources: additionalSources,
  producerEvidence: [bind(`${dir}/formal-validation.json`), bind(`${dir}/linux-interop.json`), bind(packetPath), bind(resultPath), bind(`${dir}/node-first-observation.json`)],
  commands: linux.commands.map((command) => ({ id: command.id, command: command.command, actualExitCode: command.actualExitCode, expectedExitCode: command.expectedExitCode })),
  actualLinuxCommandCounts: { total: 13, exitZero: 9, expectedRefusalExitOne: 4 }, rawStreamsVerified: raw,
  actualInputAssociation: { input: bind(packetPath), inputRawEqualsTsRunnerStdout: true, inputDigestMatchesActualLinuxStdinRecord: true, packetCount: 60, genuinelyClientEncoded: 22, codecRejectedPublicOriginals: 38 },
  completeOutputAssociation: { output: bind(resultPath), cryptographicMatches: 5, verificationRefusals: 55, syntacticallyClientEncodedButCryptoRefused: 17, recoveryRefusals: 1, signerMismatchRefusals: 16, actualResults: association, allGoCodesAndAllSuccessfulPublicKeyAddressDigestCandidateIDFieldsMatched: true },
  expectationAuthorityProbe: { input: bind(alteredPath), expectedGoCodeChangedToOKForAll60: true, packetBytesAndLimitsUnchanged: true, actualOutputByteIdentical: true },
  refusedInputs, binary: { ...binary, observedElfHeader: 'ELF64 little-endian x86_64', producerBuildInfo: buildInfo, cgoDisabledInBuildInfo: true },
  loadedNonstandardPackages: linux.loadedPackages.map((entry) => ({ importPath: entry.importPath, module: entry.module, dir: entry.dir, fileCount: entry.files.length })),
  loadedNonstandardSourceFiles: providerFiles, dependencyRawAssociatedToLoadedPackageAndFileLists: true,
  actualPlatform: { commandRuntime: 'WSL Ubuntu-22.04 Linux x86_64', buildGoVersion: 'go1.24.6', target: linux.targetEnvironment },
  linuxCiLinkage: {
    staticReview: 'Linux-only workflow executes the actual client packet producer, sends that file to the real Go interop stdin, and invokes the independent checker. Checker uses old fixed facts for all actual GoCode/Match/public key/address/digest/candidateID fields, not packet.expected as its oracle; false funds/application flags required.',
    remoteCiExecuted: false,
    checkerFirstFailure: { record: bind(`${dir}/check-go-first-observation.json`), snapshot: checkerSnapshot, observedToolExitCode: 1, durableRawArchived: false, classification: 'New checker metadata label expected not_run but actual client runner uses not_attempted; no client/Go source or result defect established.' },
    checkerSourceCorrection: 'Exact saved old/new bytes differ only by not_run→not_attempted. Current checker and workflow hashes are bound above. Old source review is preserved.',
    correctedCheckerObservation: { producer: '/root', reportedToolExitCode: 0, reportedOutput: { result: 'passed', packets: 60, clientEncoded: 22, cryptographicMatches: 5, verificationRefusals: 55, acceptedTransaction: false, fundsAuthorized: false, applied: false }, separatelyArchivedRaw: false, scope: 'Trusted root tool report in current conversation, not a reviewer rerun or fabricated durable command raw.' },
  },
  warningsAndScope: 'Saved WSL stderr warning appears on successful/refusal runs; actual exits/output determine outcome. Fixed CLI refusal is present after the platform warning. No provider/input text is treated as a success or forwarded by the program.',
  limitations: [
    'Existing Node122 remains root tool observation only; durable full TAP raw was not archived, and the first combined compiler exit was not independently retained. The later formal five commands have separate raw/zero exits. No unchanged suite was repeated or missing raw fabricated.',
    'Remote Linux CI was only statically linked, not executed. Corrected local CI checker success is root-reported tool observation without separate durable raw in this packet; first metadata-label failure snapshot/observation are preserved.',
    'This is Node24/x64 to a separate Linux/amd64 isolated candidate process with public fixed fixtures. No new Android/Hermes/iOS native envelope execution, production device signing or APK verification.',
    'Twenty-two client encodings prove syntax carriage, of which only five public fixtures pass recovery/sender matching. Seventeen syntactically valid signed packets fail cryptographic recovery or sender match; they are not accepted transactions.',
    'The other38 Go inputs are correctly labelled public originals refused by the client, not falsely labelled client-generated packets.',
    'ELF/source/provider identity and actual public cryptographic matching do not constitute independent professional cryptography/security approval or complete protocol freeze.',
    'Production suite/address derivation, wallet creation/import/secret custody/confirmation/device signing, trusted chain/accounts/simulation, nonce/fee validation, durable ledger apply/commit, funds RPC/broadcast and receipt remain unimplemented or unverified by this batch.',
  ],
  noUserKeysOrLiveWalletData: true, signatureGenerated: false, recoveredByClient: false, acceptedTransaction: false, fundsAuthorized: false, applied: false,
  fullProtocolFrozen: false, walletSigningImplemented: false, fullChainComplete: false, milestoneAcceptance: false,
};
for (const source of sourceReview.bindings) assert.equal(bind(source.path).rawSha256, source.rawSha256);
for (const source of additionalSources) assert.equal(bind(source.path).rawSha256, source.rawSha256);
fs.writeFileSync(`${dir}/engineering-review.json`, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
fs.writeFileSync(`${dir}/engineering-review.md`, `# 钱包封装候选到 Linux Go 的实际工程复核\n\n状态：passed_for_candidate_interop；专业批准：false。原源码审查保留。\n\nroot实际13命令中9次退出0、4次按预期输入拒绝退出1。当前15源码绑定、36 raw流、ELF ${binary.bytes}B/SHA ${binary.rawSha256}、全部非标准加载包/源码及buildInfo已独立关联，没有重跑套件/Go或设备操作。新checker与Linux workflow另绑定2个源码。\n\n实际TS→Linux stdin为60个packet：22个真正由客户端重新编码，38个保持客户端拒绝的公开原资料。5个完整公开密码学结果匹配、55个拒绝；22个语法通过中17个仍恢复/主体匹配失败。所有GoCode及成功的public key/address/digest/candidateID逐字段匹配；把expectedGoCode全改OK也不能改变真实输出。四个非法carrier真实固定拒绝且stdout为空。详见 [engineering-review.json](engineering-review.json)。\n\n新独立checker只读旧facts作为oracle，Linux CI已接 producer→真实Go stdin→checker，远程尚未运行。首checker将not_attempted误当not_run，原snapshot/actual1观察保留；字节证明修订只改该词。修订后的actual0/60/22/5/55为root工具报告，未伪造缺失durable raw，也未重跑原Go/Node/producer。\n\nNode122只保留root工具观察、缺durable TAP的限制继续适用。未执行Android/Hermes/iOS或设备签名；生产suite/密钥派生、逐笔确认、可信账户/模拟、耐久提交/资金RPC/回执、完整冻结和完整链均未由本批完成。Go Match只提供公开候选密码学事实，不授予资金或已应用状态。\n`, { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, sourceBindings: sourceReview.bindings.length, rawStreams: raw.length, providerFiles: providerFiles.length, packets: 60, cryptographicMatches: 5, verificationRefusals: 55, professionalApproval: false }));
