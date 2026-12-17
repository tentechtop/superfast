const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const read = (p) => fs.readFileSync(path.join(root, p));
const sha = (p) => crypto.createHash('sha256').update(read(p)).digest('hex');
const baseline = ['docs/progress/current.json', 'docs/progress/source-snapshot.json', 'docs/protocol-freeze/manifest.json', 'docs/progress/SESSION_LOG.md'];
const copies = baseline.map((p) => {
  const name = path.basename(p) + '.before';
  fs.writeFileSync(path.join(__dirname, name), read(p), { flag: 'wx' });
  return { path: p, preimage: name, sha256: sha(p) };
});
const inputs = ['AGENTS.md', 'docs/protocol-freeze/consensus-state-machine.md', 'docs/protocol-freeze/consensus-model-spec.md', 'docs/protocol-freeze/recovery-contract.md',
  'docs/protocol-freeze/consensus-context-binding.md', 'tests/models/consensus/core.mjs', 'tests/models/consensus/model.test.mjs',
  'superfas-node/internal/protocol/contextbinding/binding.go', 'superfas-node/internal/protocol/contextwire/context.go',
  'superfas-node/internal/protocol/contextid/id.go', 'superfas-node/internal/protocol/safetyrecord/codec.go', 'superfas-node/internal/protocol/safetylog/store.go',
  'superfas-node/internal/protocol/certwire/certificate.go', 'superfas-node/internal/protocol/quorumbitmap/bitmap.go', 'tests/protocol/bls-point-candidate/verify/verify.go',
  'tests/protocol/certificate-interop/go.mod', 'tests/protocol/certificate-interop/go.sum'].map((p) => ({ path: p, sha256: sha(p) }));
fs.copyFileSync(path.join(root, 'tests/protocol/certificate-interop/go.sum'), path.join(root, 'tests/protocol/consensus-core-candidate/go.sum'), fs.constants.COPYFILE_EXCL);
fs.writeFileSync(path.join(__dirname, 'preparation.json'), JSON.stringify({ at: new Date().toISOString(), dispatch: 'MANAGER-WALLET-020',
  batch: 'CONSENSUS-CORE-CANDIDATE-20261016', copies, inputs,
  allowedNewSources: 'tests/protocol/consensus-core-candidate/',
  scope: 'Single-height given seven-field context,Safe1,QC1/EXIT/TC,unique candidate intent and owned responsibility acknowledgement;no Sign/Permit/Send/Apply/finality/runtime integration',
  persistenceBoundary: 'Old safetylog cannot atomically persist full lock/highQC/viewfloor/entry state. Real adapter preflights unsupported;explicit development test store only exercises candidate ordering and conveys no production authority',
  registration: 'pending new-source independent review and node029 WIP;no sync/manifest/source-snapshot refresh',
  F001: 'open', original015Retried: false, fundsEnabled: false, fullProtocolFrozen: false,
}, null, 2) + '\n', { flag: 'wx' });
const c = JSON.parse(read('docs/progress/current.json'));
c.updatedAt = new Date().toISOString();
c.session.activeWorkPackage = 'M0.04';
c.resume.step = '020正在新增独立Go共识状态内核候选，实现Safe1/锁/退出/TC/唯一候选意图与逐请求确认，不是网络共识。复用完整七字段codec/ID/proof/日志语法；旧safetylog缺完整原子state责任明确拒绝实际接线，开发fixture只测无生产权限的候选顺序。节点029新组合模型WIP与本批新源未审，manifest/source snapshot/handoff sync保持pending；原F001/015/真实历史、块验证、签名和完整冻结门不变。';
c.collaboration.coordinatorBatch = { id: 'CONSENSUS-CORE-CANDIDATE-20261016', dispatch: 'MANAGER-WALLET-020',
  status: 'in_progress_new_go_state_kernel_candidate', evidence: 'docs/progress/evidence/consensus-core-candidate-2026-10-16/preparation.json',
  node029: 'parallel model WIP,not reviewed or globally registered', milestoneCompleted: false, productFundingEnabled: false,
  handoffSync: 'deferred_new_source_review_and_node029' };
fs.writeFileSync(path.join(root, 'docs/progress/current.json'), JSON.stringify(c, null, 2) + '\n');
console.log(JSON.stringify({ fixedInputs: inputs.length, baseline: copies.length, newModule: 'consensus-core-candidate', registration: 'pending' }));
