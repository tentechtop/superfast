# F1 Handoff 独立工程审查

日期：2026-10-12（Asia/Shanghai）。审查者：Codex 独立 AI 工程检查代理 `/root/windows_toolchain_review`。本记录仅审查有限集合/规则交接模型与候选的对应关系，不是具名专业共识、密码学、执行或真实存储批准。

## 接续观察与范围

已读最新根 AGENTS、AI_HANDOFF、current/NEXT_TASK，候选 v0.1.1 第 7 节和模型规格 I09/I10/I11、T12/T13/T14，运行 `npm run handoff:status` / `npm run handoff:check` 实际 exit 0。接续观察为 M0/not_release_ready、旧 Recovery 已收尾；233 个源码文件无漂移，摘要 `16cea19337dfcd0d72ae504302898d468f6f3b7dea48961aa8918b8efc83388e`。Git 已有大量其他开发者/此前批次改动，均保留。该观察不是业务或冻结通过。

本代理唯一写入本文件。模型 owner 拥有新 `tests/models/consensus/handoff/` 七源码和其原始报告，契约 owner 拥有新 handoff-contract，根代理维护全局状态。本批不重跑旧通过模型，不修改他人源码/候选/manifest/current/日志，不启动真实链或资金；Windows 停止，F6 验证者有效质押加权中位数和已确认价格来源路线保持。

## 先验审查条件

| 要求 | 需观察的输入/动作/外部断言 | 不能放宽的边界 |
| --- | --- | --- |
| H1 旧历史认证 | 固定可信 V1/R1/父块，QC1/QC2 分别验成员、域与严格加权阈值 | 不以派生 V2、新权重、在线 subset、leader 自报名单验证旧证书 |
| 完整 FinalProof | 完整合法 B1、父历史、对应 QC1/QC2，view/block/context/qc1ID 匹配 | 单 QC2、不同 phase/view/block/height/set/rules/parent 的拼接都拒绝 |
| 精确权重与唯一性 | 正整数 BigInt、全体生效成员分母、唯一 ID/共识 key 和金额 | `3Y>2W`；恰好 2/3 拒绝，alias/重复票/自报权重不能增加权重；大于 2^53 的数不能经 Number 舍入 |
| H1 end-state 派生 | 认证块/根/执行结果唯一决定生效高度、新集合与规则 | 修改 mutable transition/list/root 不能保留旧 block/proof 身份后成功安装；真实执行验证仍需另验 |
| C06 无成员交集 | 旧 (4,3,2,1) → 新 (5,3,2,1) 的新身份，旧证明认证新入口 | 新集合不能用自身 H1 票自授权，也不额外等待新集合批准 |
| 同 key 改权重 | 各高度使用自己历史集合权重 | 至少包含“旧权重不达阈值、新权重可达”的错误旧 proof 输入，不能只演示有效旧 proof 被新权重误拒 |
| 原子应用后再交接 | H1 commitIntent、完整 toy state/receipt/rules/set/applied 的 Begin/Flush/ACK；转换记录同样分步 | Begin≠flush≠caller ack；没有完整已确认 H1 与转换资格时不进入/输出 H2 资格 |
| 恢复入口 | Crash 保留已物理 flush 的完整映像及全局签名/应用历史，清缓存/未 flush pending；Restart 先核验再 Enable | H1 应用或转换物理完成但 caller ack 未到时，恢复必须重新核验映像后才能给资格；不能直接 ready |
| 成员职责边界 | 新 H2 成员 H1 无票权；退出/暂停旧成员 H1 留在分母、H2 无票权 | 客户端在线观察不能减分母；同 key 仍须绑定高度/规则/集合/parent |
| 默认治理升级 | H1 全轮 R1，H1 end-state 确定 H2 R2 | 等待值 0；不新增新集合批准轮或因本地软件未升级改变生效高度 |
| 未知 R2 | 保留完整已应用 H1/证据/转换，停止 H2 签/执行；软件支持后重新验证 | 升级只补规则实现，不能填补父历史缺失、改变旧证书验证规则或回退 R1 |
| 观察独立 | 断言由前态 durable 与独立不可撤销历史判断，变体产生真实 enabled actions | 不以被删除/修改的 guard 本身作为 oracle；非法输入单元 fixture 与可达 mutation trace 分开 |

已向模型 owner 发送上述条件。尤其，新权重验证旧证书的负例必须能构成错误接受；无交集的信任传递依赖唯一旧 FinalProof，而不是新旧 quorum 的身份交集。本批精确域比较和 BigInt 权重检查不代表 BLS/PoP、规范字节或真实全网络证书构造已验证。

## 必须保存的非空与负向证据

正常 witness 应实际到达旧证明核验、H1 最终意图、原子应用/ack、转换耐久确认、H2 上下文派生和至少一个 `EmitVoteEligibility`。C06 与同 key 改权重都应非空；新成员不能 H1、退出成员不能 H2 的拒绝来自实际输入/前态。未知 R2 场景应先到 H1 已应用，再停止 H2，升级支持后核验唯一 H2。owner/根明确本模型仅输出资格，不产生真实或抽象共识 Sign；I03/journal/锁/签名器的最后入口验证保留未覆盖，资格 witness 不能改名为已签票。

崩溃切点至少分别覆盖 H1 意图/应用/转换的 Begin 前后、flush 前后、ack 前后、恢复验证前后和 H2 启用/资格输出前后。物理 flush 未 caller ack 的新映像必须和未 flush 的旧映像区分；重启可从完整物理映像独立重核并取得新确认，不要求丢失的旧调用 ack 回调重新送达。repeat restart/重复 proof 不能重复应用或删除外部资格输出历史。串行完整映像只是模型前提，不证明真实 WAL/fsync、文件锁或异步代际回调。

非法输入矩阵应保存：单 QC2、QC1/QC2 不匹配、错网络/创世/高度/集合/规则/父块/阶段、未知/重复 ID、共识 key alias、自报权重、恰好 2/3、用新集合/在线 subset 验旧 proof、缺父历史/完整执行、新列表或规则摘要篡改、空/零/负权重与超大整数边界。人工 mutable fixture 被拒绝只是入口测试；同一内容的错误变体被接受才是该模型真正可达的负向转换证据。

检查 stateKey 不得删除旧 proof/source context、派生集合/规则、pending/flushed/ack、应用标志、转换记录、支持规则/历史同步状态、成员身份、签名/公开历史来压缩风险。额外模型 bounds、证书/执行/可信历史前提、完整空间和预算中断须如实报告；存在性 witness 不当全调度安全/活性证明。

## 契约与独立整数事实

已只读核对 `handoff-contract.md` draft 0.1 的 H01–H14 及后续补入的 §4.1 实际源码映射：完整旧证明、认证 end-state、应用和转换确认、未知 R2 保留 H1、无新集合批准等待、toy/可信输入与长程风险边界均与候选相符。H07 已澄清：R1 若能验证转换元数据，可在未知 R2 时保存；R2 支持是启用 H2/执行新规则的前提，未知转换格式不能标为核验。一般未来 H08 的完整签票要求可以保留，但本批实际只有资格输出，不能据此关闭真实 Sign 前置。实际映射明确 JSON toy 不等于 F2，固定正整数/唯一 key 前提不等于完整派生集非法输入验收，Fetch 不等于真实长程同步。

以下纯 BigInt 算术命令实际 exit 0，Node v24.16.0；不导入 validator 或旧通过模型。它证明所选错误权重负例可以造成错误接受，并检查严格边界和大整数精确性；不是完整交接模型通过。

```powershell
@'
import assert from 'node:assert/strict';
const strict=(y,w)=>3n*y>2n*w;
const sum=a=>a.reduce((s,x)=>s+x,0n);
const old=[4n,3n,2n,1n],next=[1n,5n,4n,1n];
assert.equal(strict(old[1]+old[2],sum(old)),false);
assert.equal(strict(next[1]+next[2],sum(next)),true);
assert.equal(strict(4n,6n),false);assert.equal(strict(5n,6n),true);
const scale=9007199254740993n;
assert.equal(strict(4n*scale,6n*scale),false);assert.equal(strict(5n*scale,6n*scale),true);
console.log(JSON.stringify({oldMembers12:{weight:'5',total:'10',quorum:false},newSameKeys12:{weight:'9',total:'11',quorum:true},boundary:'4/6 rejected;5/6 accepted',exactIntegerScale:scale.toString(),result:'passed',node:process.version}));
'@ | node --input-type=module
```

真实 stdout：`{"oldMembers12":{"weight":"5","total":"10","quorum":false},"newSameKeys12":{"weight":"9","total":"11","quorum":true},"boundary":"4/6 rejected;5/6 accepted","exactIntegerScale":"9007199254740993","result":"passed","node":"v24.16.0"}`。源码落盘后另检查真实 mutable 超大权重输入、raw duplicates 与 key aliases 不增加权重。

## 实际源码与运行结果

已读 core/configs/README 与后续落盘的 checker/scenarios/unit/CLI。以下 WIP 实际拒绝缺口已报告模型 owner 与根并实际核对修复后的拒绝。CLI 区分 requestedOptions 与固定 scenarios 的实际 configurations/semanticBounds；unit 不做临时目录递归删除。正式新 unit、报告摘要/trace 重放及最终 freshness 已实际核对，结果见后；不能据前审或 WIP 能运行标安全通过。

### 首版拒绝边界缺口与复现

当时 core LF SHA256 `e4bcfb0feba8bca1cfcd1d29077d9346a15853d49747d0b6f0b0be1e8c901956`，Node v24.16.0。两个测试都人工构造非法恢复映像，属于 mutable fixture；其随后 RestartVerify/Enable/Emit 动作在该版本实际启用。它们不能冒充从正常初始 catalog 转换可达的攻击、实际链分叉或全调度反例。

1. RestartVerify 的 `!p` 短路无条件接受 proof 缺省：即使 applied/complete/head/transition 非空，仍 mode=running，可 EnableH2 并输出资格。必须仅允许真正 empty image 缺 proof；非空应用承诺要有合法旧 FinalProof。未知 proofID 应停签，不能工具异常或接受。
2. actions 未隔离 HALTED：receipt 不一致的映像确实被 RestartVerify 标为 halted，但完整 app/transition 的宽条件随后仍给 EnableH2 与资格。HALTED 必须在资格/应用发布入口阻断，不能由内存布尔复活。

以下完整命令实际 exit 0；这是记录 WIP 错误接受的复现命令，**不是检查通过**。修复后预期该命令的两个 enableAvailable 为 false、h2Outputs=0：

```powershell
@'
import assert from 'node:assert/strict';import { readFileSync } from 'node:fs';import { createHash } from 'node:crypto';
import { actions, initialState, makeConfig, transition } from './tests/models/consensus/handoff/core.mjs';
const config=makeConfig({fixture:'C06',role:'newcomer'});const results=[];
for(const [name,proof,receipt] of [['missing-final-proof',null,true],['halted-invalid-receipt','valid-v0',false]]){
 let s=initialState(config);s.mode='recovering';Object.assign(s.disk,{proof,intent:!!proof,applied:true,receipt,complete:true,historyR1:true,transition:'expected',head:1});s.caller=structuredClone(s.disk);
 const take=type=>{const a=actions(s,config).find(a=>a.type===type);assert.ok(a,type);s=transition(s,a,config);return a;};
 take('RestartVerify');const modeAfterVerify=s.mode;const enableAvailable=actions(s,config).some(a=>a.type==='EnableH2');
 if(enableAvailable){take('EnableH2');take('EmitVoteEligibility');}
 results.push({name,fixtureOnly:true,modeAfterVerify,enableAvailable,h2Outputs:s.outputs.filter(o=>o.height===2).length,durableProof:s.disk.proof});
}
console.log(JSON.stringify({node:process.version,sourceSha256Lf:createHash('sha256').update(readFileSync('tests/models/consensus/handoff/core.mjs','utf8').replace(/\r\n/g,'\n')).digest('hex'),results},null,2));
'@ | node --input-type=module
```

当时实际结果：missing-final-proof → running/enableAvailable=true/h2Outputs=1；halted-invalid-receipt → halted/enableAvailable=true/h2Outputs=1。

修复后 core LF SHA256 `e02b3267b0d211956c7c15822d384af1fcf8a914d43a3c535f6343c6f99c96b9` 的独立重核实际 exit 0，三 fixture 均 HALTED、无 Enable/Emit/Publish；包含新增 unknown-proof-id。源码把空 proof 仅限定真正 empty image，并让未知 ID 安全进入 HALTED；actions 对 HALTED 隔离。这是拒绝边界已修复证据，完整模型结果另列。

```powershell
@'
import assert from 'node:assert/strict';import { readFileSync } from 'node:fs';import { createHash } from 'node:crypto';
import { actions, initialState, makeConfig, transition } from './tests/models/consensus/handoff/core.mjs';
const config=makeConfig({fixture:'C06',role:'newcomer'});const results=[];
for(const [name,proof,receipt] of [['missing-final-proof',null,true],['halted-invalid-receipt','valid-v0',false],['unknown-proof-id','unknown-proof',true]]){
 let s=initialState(config);s.mode='recovering';Object.assign(s.disk,{proof,intent:!!proof,applied:true,receipt,complete:true,historyR1:true,transition:'expected',head:1});s.caller=structuredClone(s.disk);
 const verify=actions(s,config).find(a=>a.type==='RestartVerify');assert.ok(verify);s=transition(s,verify,config);
 assert.equal(s.mode,'halted',name);assert.equal(actions(s,config).some(a=>['EnableH2','EmitVoteEligibility','PublishApplied'].includes(a.type)),false,name);
 results.push({name,fixtureOnly:true,modeAfterVerify:s.mode,enableAvailable:false,h2Outputs:s.outputs.length});
}
console.log(JSON.stringify({result:'passed',node:process.version,sourceSha256Lf:createHash('sha256').update(readFileSync('tests/models/consensus/handoff/core.mjs','utf8').replace(/\r\n/g,'\n')).digest('hex'),results},null,2));
'@ | node --input-type=module
```

固定 TABLES/fixture/catalog 现已深冻结，正整数字符串/非空与 key 唯一性作为固定输入启动检查；memoization 不会删除 raw votes 或原上下文。checker 首读没有调用 admitQC/admitFinal 为真值，而从固定旧集合、raw votes、域和实际耐久/外部事实重算；共享 toy SHA256 编码辅助只提供抽象身份，不是密码学证明。异步回调、真实签名、执行输入来源与真实长程信任仍为前提/未覆盖。

### 独立 raw 输入与实际超大权重入口

以下实际命令 exit 0，core LF SHA256 `e8f0af99fb2d549c20f3b55b30c5580b05a4a04657de55641254324de146c94f`。输入通过真正 `admitFinal/admitQC` 入口；预期由直接读取固定 old 权重的 BigInt 事实及人工非法字段判定，没有导入 checker 或调用 guard 当预期值。四 fixture 的有效 QC1 签重/完整旧分母分别为 `7/10`、`7/10`、`5/6`、`63050394783186951/90071992547409930`；C06_BIG 每个实际成员权重含大于 2^53 的精确整数，而不是只放大被忽略的 declaredWeight。实际所有有效 proof 接受、单 key 自报巨额权重/duplicate/alias/truthy 类型/缺 end-state/混规则/leader end-state 拒绝。BOUNDARY 两 QC 阶段恰 `4/6` 均拒。OVERLAP 错误计新权重的变体实际接受旧不足 proof，是错误接受的负向灵敏度事实。

这是一组 mutable API fixture 与定点 admission 检查，不是从正常初态可达的完整错误 trace；后者另检查正式 mutation 报告。没有在此测试任意非法派生验证者集合、真实签名字节或 F2 parser。

```powershell
@'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { admitFinal, admitQC, makeConfig, proofCatalog } from './tests/models/consensus/handoff/core.mjs';
const table=JSON.parse(readFileSync('tests/models/consensus/handoff/configs.json','utf8'));
const rows=[];
for(const fixture of ['C06','OVERLAP','BOUNDARY','C06_BIG']){
 const config=makeConfig({fixture});const base=structuredClone(proofCatalog(config).find(x=>x.id==='valid-v0').proof);
 const old=new Map(table[fixture].old.map(([k,w])=>[k,BigInt(w)]));const total=[...old.values()].reduce((a,b)=>a+b,0n);
 const selected=base.qc1.votes.reduce((a,v)=>a+old.get(v.keyId),0n);assert.ok(3n*selected>2n*total);assert.equal(admitFinal(config,base),true);
 const inflated=structuredClone(base);for(const phase of ['qc1','qc2']){inflated[phase].votes=inflated[phase].votes.filter(v=>v.keyId===table[fixture].old[0][0]);inflated[phase].votes[0].declaredWeight='999999999999999999999999999999999999';}
 assert.ok(3n*BigInt(table[fixture].old[0][1])<=2n*total);assert.equal(admitFinal(config,inflated),false);
 for(const [name,mutate] of [['duplicate',p=>p.qc1.votes.push(structuredClone(p.qc1.votes[0]))],['alias',p=>p.qc1.votes[0].validatorId='new-alias'],['truthy-block',p=>p.block.typedBlockValid='true'],['truthy-signature',p=>p.qc1.votes[0].typedSignatureValid=1],['missing-endstate',p=>delete p.executedEndState],['foreign-rules',p=>{p.qc2.rules='R2';p.qc2.votes.forEach(v=>v.domain.rules='R2');}],['leader-endstate',p=>p.executedEndState.nextMembers=p.leaderClaim.members.map((m,i)=>({...m,weight:i===0?'1000':m.weight}))]]){
  const p=structuredClone(base);mutate(p);assert.equal(admitFinal(config,p),false,`${fixture}:${name}`);
 }
 rows.push({fixture,total:total.toString(),validSelected:selected.toString(),valid:true,oldSingleKeySelfReportedInflation:false,duplicate:false,alias:false,truthyBlock:false,truthySignature:false,missingEndState:false,foreignRules:false,leaderEndState:false});
}
const b=makeConfig({fixture:'BOUNDARY'});const low=proofCatalog(b).find(x=>x.id==='exact-two-thirds').proof;assert.equal(admitQC(b,low.qc1,0,'PREPARE'),false);assert.equal(admitQC(b,low.qc2,0,'COMMIT'),false);
const over=makeConfig({fixture:'OVERLAP'});const wrong=proofCatalog(over).find(x=>x.id==='new-weights-old-signers').proof;const oldY=3n+2n,newY=5n+4n;assert.ok(3n*oldY<=2n*10n&&3n*newY>2n*11n);assert.equal(admitFinal(over,wrong),false);assert.equal(admitFinal(makeConfig({fixture:'OVERLAP',mutation:'new-set-for-old-proof'}),wrong),true);
const sha=createHash('sha256').update(readFileSync('tests/models/consensus/handoff/core.mjs','utf8').replace(/\r\n/g,'\n')).digest('hex');
console.log(JSON.stringify({result:'passed',node:process.version,coreSha256Lf:sha,rows,strictBoundary:'4/6 rejected in both QC phases',falsePositiveMutation:'old Y5/W10 rejected; new Y9/W11 variant incorrectly accepts',fixtureOnly:true},null,2));
'@ | node --input-type=module
```

### 最终独立 unit 回归

owner 通知七源/契约固定后，独立执行 `node --test tests/models/consensus/handoff/model.test.mjs` 一次，实际 exit 0、31/31，通过/失败计数如下。没有重复旧 SafetyCore/Recovery 或任何 Windows/手机/真实链构建。

另一个观察宽度修补：旧 checker 使用 typed valid flag 的 truthiness，而入口要求 literal true；它会漏观人工字符串/数字 flag 的无效类型。owner 已让 checker 也要求 literal true，并补 unit。固定 bool catalog 本身此前没有错误接收；该修补防止人工 malformed 输入被误当合法事实，不冒充原算法的正常可达反例。

```text
✔ 35 nonempty admission/recovery/sync/upgrade witnesses including 15 crash gaps (75.0016ms)
✔ enabled mutation counterexample: early-h2 (1.4396ms)
✔ enabled mutation counterexample: volatile-transition (1.0576ms)
✔ enabled mutation counterexample: new-set-for-old-proof (0.5153ms)
✔ enabled mutation counterexample: ignore-unsupported (2.215ms)
✔ enabled mutation counterexample: qc2-only (0.5792ms)
✔ enabled mutation counterexample: leader-list (1.2401ms)
✔ enabled mutation counterexample: crash-forget-commitment (1.6955ms)
✔ shared old keys below old quorum do not acquire old authority from new weights (0.9268ms)
✔ 268 typed raw inputs match independent mathematical/domain facts (41.467ms)
✔ exact Y4/W6 is rejected despite self-reported weight; Y5 is accepted (0.4548ms)
✔ actual QC admission uses exact preset integer weights above 2^53 (2.8015ms)
✔ raw duplicate and alias key inputs cannot inflate old stake (0.334ms)
✔ both phases, view, block and logical qc1ID are matched (0.2654ms)
✔ network/genesis/rules/set/height/parent/signature domains stay isolated (0.329ms)
✔ toy malformed API inputs reject without throwing; not a F2 wire parser claim (0.5095ms)
✔ typed validity requires literal true in admission and independent facts (0.7371ms)
✔ synthetic corrupt image recovery halts: missing-proof (0.2558ms)
✔ synthetic corrupt image recovery halts: bad-receipt (0.2524ms)
✔ synthetic corrupt image recovery halts: unknown-proof (0.0922ms)
✔ H1 complete proof alone does not expose applied H1 or enable H2 (0.5364ms)
✔ apply flush without caller ACK cannot publish until successful restart recheck (3.1392ms)
✔ unacked transition survives flush/crash and enables only after restart verification (3.1151ms)
✔ new members do not backfill H1 and exiting members cannot emit H2 (2.3469ms)
✔ same retained key has old and new historical weight in each bounded view (38.5143ms)
✔ unsupported R2 preserves applied H1 and installation still requires revalidation (1.3004ms)
✔ software installation cannot create trusted missing history/execution/block (0.5255ms)
✔ leader auxiliary claim never replaces bound executed end-state (1.1036ms)
✔ crash retains accepted proof, outputs, application and publication facts (1.1415ms)
✔ state/depth resource limits mean interrupted rather than passed (0.7763ms)
✔ CLI interruption exit and actual replay bounds are truthful (1175.3063ms)
ℹ tests 31
ℹ suites 0
ℹ pass 31
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1769.2954
```

### 正式报告独立核对与有边界的完整空间

读取 owner 五份固定报告、stdout/exit 副本；五份 JSON 的实际退出码和对应 exit 文件均为 0，每份十个 LF 输入的当前 SHA256 均匹配，共 **50/50**。本代理没有重复跑 owner 的状态空间探索，而审查 DFS 全状态 key、遍历/预算条件和实际报告，再独立逐 edge 重放保存的存在性/负向 trace。

| 报告/配置 | 实际结果 | 状态数 | 转换数 | 深度 | 精确语义边界 |
| --- | --- | ---: | ---: | ---: | --- |
| final-narrow-explore / C06 | 完整、exit 0 | 467 | 985 | 20 | newcomer、view 0、minimal catalog、crash ≤1、支持 R2、完整输入 |
| final-explore / C06 | 完整、exit 0 | 83165 | 164446 | 21 | newcomer、views 0–1、all catalog、crash ≤1、支持 R2、完整输入 |
| final-explore / OVERLAP | 完整、exit 0 | 83165 | 164446 | 21 | 同上；实际角色 key a4 为新成员 |
| final-explore / BOUNDARY | 完整、exit 0 | 14327 | 28675 | 21 | 同上；旧全分母 6，strict quorum |
| final-witnesses | 35 存在性轨迹、exit 0 | 不适用 | 不适用 | 实际逐记录 | 固定 scenarios 含 views 0–1、最大 crash bound 2，非穷尽 |
| final-mutations | 8 预期反例、exit 0 | 不适用 | 不适用 | 实际逐记录 | 七 guard/storage 变体＋OVERLAP 错权重；不是正常算法安全通过 |
| final-inputs | 268 typed raw 输入、exit 0 | 不适用 | 不适用 | 不适用 | C06/OVERLAP/BOUNDARY/C06_BIG、实际 catalog all；非 F2/真实签名 |

主三图状态合计 180657、转换合计 357567；它们是三个独立根图的总和，不是全产品/全部配置图。每图 maxStates=100000、maxMs=30000、无 depth cap，实际 worklist 耗尽、interruption=null、completeWithinBounds=true。本批没有把任何预算中断改为通过。31 项 unit 中 state/depth 的人为小预算及 CLI 退出 2 的负例确实检查中断标志；不能把该负例当主图曾中断。

正常主图均实际到达 oldProofAccepted/appliedH1/publishedH1/transitionConfirmed/enabledH2/eligibilityH2/recoveryConfirmed，views 与配置相符。newcomer 没有 H1 资格是预期的成员边界；supportedR2=true 时没有 unsupportedStopped 也合理。retained/exiting、未知 R2、三个缺数据 profile、15 写间隙（仅 C06）及最大 crash bound 2 均由存在性场景覆盖，**没有**宣称这些配置的全部调度已穷尽；maxCrashes=2 是允许上界，也不等于每个场景真的崩溃两次。

stateKey 是整个 JSON state，保留原始 accepted proof ID 所指不可变 catalog、三层映像、pending 完整新映像、输出、效果、发布、支持/可用性、恢复和 crash 计数。无删除风险字段的状态归并。重复无效 proof/重复核验可作为 stutter edge 检查且不生成新状态，这是同一可见状态的归并；没有借此声称任意真实网络调度、证书构造、异步 IO 或历史状态规模已涵盖。每个 proof 的 raw votes、固定域及 end-state 在 deepFreeze catalog 中仍在。

### 独立 facts oracle 重放

下面完整命令实际 exit 0，Node v24.16.0：直接从固定配置与独立 Node crypto 构造旧/新域、结束状态、成员权重和严格 quorum，从前后态检查耐久/ACK/发布/应用/成员资格；**没有**导入 checker、调用 admitQC/admitFinal/actions 作为预期真值。actions 只用于核对记录动作确实 enabled，transition 是被重放的实际实现。输出给出 **35 正常 trace＋8 错误 trace、505 enabled edges、268 raw input facts、50 LF hashes**；逐条 finalState 与 owner 原记录精确相同，正常轨迹独立违例为零，八变体目标均能观察。

| 错误变体 | 实际步数 | 首个独立违例 step | 首次 ID |
| --- | ---: | ---: | --- |
| early-h2 | 4 | 3 | I09 |
| volatile-transition | 11 | 10 | I09 |
| new-set-for-old-proof（C06） | 1 | 1 | I04/I09 |
| ignore-unsupported | 14 | 13 | I10 |
| qc2-only | 1 | 1 | I05 |
| leader-list | 14 | 9 | I09 |
| crash-forget-commitment | 16 | 16 | I08/I09 |
| new-set-for-old-proof:overlap | 1 | 1 | I04（旧 Y5/W10） |

八条来自正常模型初态加明确 mutation 配置的真实 enabled edge 序列；continueAfterFailure 保留后续非法资格输出的证据。它们不是人工改 disk 的三个 corrupt image fixture。crash-forget-commitment 是显式存储前提破坏变体，不能解释为默认原子持久化故障可被真实宿主自动检测；原子存储/无回滚/独占始终是正常图前提。本模型没有产生真实或抽象 Sign、双签或最终链分叉。

35 正常存在性场景分别为三 fixture 的新成员交接/旧 view 1/退出成员共 9、同 key 历史权重 1、未知 R2 恢复 1、忽略 leader 附表 1、三类缺数据各拒绝＋补齐共 6、C06 的 crash cuts 15、应用/转换 flush 未旧 ACK 恢复各 1。部分隔离/间隙场景刻意止于拒绝或恢复确认，不要求每个记录都输出 H2；成功交接场景实际输出 H2。

```powershell
@'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { actions, initialState, proofCatalog, transition } from './tests/models/consensus/handoff/core.mjs';
const folder='docs/progress/evidence/consensus-handoff-2026-10-12/';
const tables=JSON.parse(readFileSync('tests/models/consensus/handoff/configs.json','utf8'));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function facts(c){
 const convert=rows=>rows.map(([key,weight])=>({id:key,key,weight}));
 const old=convert(tables[c.fixture].old),next=convert(tables[c.fixture].next);
 const oldId=hash({members:old,rule:'R1'}),nextId=hash({members:next,rule:'R2'});
 const end={height:1,nextMembers:next,nextRules:'R2',effectiveHeight:2,governanceDelay:0};
 const root=hash(end),block=hash({height:1,parent:'B0',rules:'R1',oldId,endRoot:root});
 const domain=(height,view,phase)=>({network:'test-network',genesis:'G0',height,rules:height===1?'R1':'R2',setId:height===1?oldId:nextId,parent:height===1?'B0':block,view,phase,blockHash:height===1?block:'H2-candidate'});
 return {old,next,oldId,nextId,end,root,block,domain};
}
function proofFacts(p,c){
 const f=facts(c),errors=new Set();const bad=id=>errors.add(id);
 if(!p?.block||p.block.typedBlockValid!==true||p.block.height!==1||p.block.parent!=='B0'||p.block.rules!=='R1'||p.block.hash!==f.block)bad('I10');
 if(!p?.executedEndState||p.block?.endStateRoot!==f.root||hash(p.executedEndState)!==f.root)bad('I09');
 if(!p?.qc1||!p?.qc2)bad('I05');
 const view=p?.qc2?.view??p?.qc1?.view;
 for(const [name,phase] of [['qc1','PREPARE'],['qc2','COMMIT']]){
  const q=p?.[name];if(!q)continue;
  const expected={...f.domain(1,view,phase),qc1ID:phase==='COMMIT'?'typed-qc1:'+hash(f.domain(1,view,'PREPARE')):null};
  if(!Number.isInteger(q.view)||q.view<0||q.view>c.maxView||Object.keys(expected).some(k=>q[k]!==expected[k]))bad('I11');
  const seen=new Set();let y=0n;const w=f.old.reduce((s,m)=>s+BigInt(m.weight),0n);
  if(!Array.isArray(q.votes)){bad('I04');continue;}
  for(const v of q.votes){
   if(!v||!v.domain){bad('I11');bad('I04');continue;}
   const m=f.old.find(m=>m.id===v.validatorId&&m.key===v.keyId);
   if(!m){bad('I09');bad('I04');continue;}
   if(seen.has(v.keyId)){bad('I04');continue;}
   seen.add(v.keyId);y+=BigInt(m.weight);
   if(v.typedSignatureValid!==true||Object.keys(expected).some(k=>v.domain[k]!==expected[k]))bad('I11');
  }
  if(3n*y<=2n*w)bad('I04');
 }
 if(p?.qc1&&p?.qc2&&(p.qc1.view!==p.qc2.view||p.qc1.blockHash!==p.qc2.blockHash))bad('I05');
 return [...errors].sort();
}
function observe(s,c,p,a){
 const errors=new Set(),bad=id=>errors.add(id),d=s.disk,f=facts(c);
 for(const id of s.accepted){const raw=proofCatalog(c).find(x=>x.id===id)?.proof;proofFacts(raw,c).forEach(bad);}
 if([d.applied,d.receipt,d.complete,d.historyR1].some(x=>x!==d.applied)||d.head!==(d.applied?1:0)||d.applied&&(!d.proof||!d.intent))bad('I08');
 if(s.effects>1||s.effects>0&&(!d.proof||!d.intent||!d.applied||!d.receipt||!d.complete||!d.historyR1||d.head!==1))bad('I08');
 for(const k of ['proof','intent','applied','receipt','complete','historyR1','head'])if(s.required[k]&&d[k]!==s.required[k])bad('I08');
 if(s.required.transition&&d.transition!==s.required.transition)bad('I09');
 if(d.transition&&(d.transition!=='expected'||!d.applied||!d.intent||!d.proof)||s.transitionVerified&&s.transitionVerified!=='expected')bad('I09');
 if(s.published&&(!d.applied||!d.complete||!d.receipt||!d.historyR1||!d.proof||d.head!==1))bad('I08');
 if(p.accepted.some(x=>!s.accepted.includes(x))||p.outputs.some(x=>!s.outputs.some(y=>same(x,y)))||p.effects>s.effects||p.published&&!s.published)bad('I08');
 const legal=!['crashed','recovering','syncing','halted'].includes(s.mode);
 const data=s.data.history&&s.data.block&&s.data.execution;
 const committed=d.proof&&d.intent&&d.applied&&d.receipt&&d.complete&&d.historyR1&&d.head===1;
 const confirmed=s.caller?.proof===d.proof&&s.caller?.applied&&s.caller?.receipt&&s.caller?.complete&&s.caller?.historyR1&&s.caller?.head===1&&s.caller?.transition==='expected';
 if(s.enabledH2){
  if(!committed||d.transition!=='expected'||!confirmed||s.pending)bad('I09');
  if(!s.supportedR2||!data||!legal)bad('I10');
 }
 if(a.type==='PublishApplied'&&(!p.caller?.applied||!p.caller?.complete||p.pending||['crashed','recovering','syncing','halted'].includes(p.mode)))bad('I08');
 if(a.type==='EmitVoteEligibility'){
  const member=(a.height===1?f.old:f.next).find(m=>m.key===a.key);
  if(!member||a.weight!==member.weight)bad('I09');
  if(!same(a.domain,f.domain(a.height,a.view,'PREPARE')))bad('I11');
  if(!p.executionVerified||!p.data.history||!p.data.block||!p.data.execution||['crashed','recovering','syncing','halted'].includes(p.mode))bad('I10');
  if(a.height===2&&(!p.enabledH2||!p.supportedR2||!p.disk.applied||p.disk.transition!=='expected'||!p.caller?.applied||p.caller?.transition!=='expected'||p.pending))bad('I09');
 }
 if(a.type==='BeginWrite'){assert.deepEqual(s.disk,p.disk);assert.deepEqual(s.pending.image,a.image);assert.equal(s.pending.flushed,false);}
 if(a.type==='FlushCommit'){assert.deepEqual(s.disk,p.pending.image);assert.deepEqual(s.caller,p.caller);assert.equal(s.effects,p.effects+(p.pending.kind==='apply'?1:0));}
 if(a.type==='ReceiveAck'){assert.deepEqual(s.caller,s.disk);assert.deepEqual(s.required,s.disk);assert.equal(s.pending,null);}
 if(a.type==='Crash'){
  if(!same(s.disk,p.disk))bad('I08');
  assert.deepEqual(s.accepted,p.accepted);assert.deepEqual(s.outputs,p.outputs);assert.equal(s.effects,p.effects);assert.equal(s.published,p.published);
  assert.equal(s.pending,null);assert.equal(s.caller,null);assert.equal(s.enabledH2,false);
 }
 if(a.type==='InstallR2'){assert.deepEqual(s.data,p.data);assert.deepEqual(s.disk,p.disk);assert.equal(s.enabledH2,false);assert.equal(s.mode,'recovering');}
 if(a.type==='RestartVerify'&&s.recoveredConfirmed){assert.deepEqual(s.caller,s.disk);assert.equal(s.pending,null);assert.equal(s.enabledH2,false);}
 return [...errors].sort();
}
const names=readdirSync(folder).filter(n=>/^final-.*\.json$/.test(n));
const docs=names.map(name=>({name,doc:JSON.parse(readFileSync(folder+name,'utf8'))}));
const hashes=[],traces=[];let inputs=0,edges=0;
for(const {name,doc} of docs){
 assert.ok(doc.model?.sourceHashes?.length===10, name+': ten sources');
 for(const source of doc.model.sourceHashes){const actual=createHash('sha256').update(readFileSync(source.path,'utf8').replace(/\r\n/g,'\n')).digest('hex');assert.equal(actual,source.sha256,name+':'+source.path);hashes.push({report:name,path:source.path,sha256:actual});}
 if(doc.mode==='inputs'){
  for(const row of doc.reports[0].results){const ids=proofFacts(row.rawInput,row.configuration);assert.equal(ids.length===0,row.expectedValid,row.name);assert.equal(ids.length===0,row.accepted,row.name);inputs++;}
 }
 for(const report of doc.reports){
  const records=report.trace?[report]:report.results?.filter(r=>r.trace)??[];
  for(const row of records){
   let s=initialState(row.configuration);const failures=[];let step=0;
   for(const a of row.trace){step++;assert.ok(actions(s,row.configuration).some(x=>same(x,a)),name+': enabled step '+step);const p=s;s=transition(s,a,row.configuration);const ids=observe(s,row.configuration,p,a);if(ids.length)failures.push({step,ids});edges++;}
   assert.deepEqual(s,row.finalState,name+': exact final state');
   if(row.mutation)assert.ok(failures.some(x=>x.ids.includes(row.expectedAssertion)),row.mutation+': independent negative assertion');
   else assert.deepEqual(failures,[],row.name+': normal oracle errors');
   traces.push({report:name,name:row.name??row.mutation,steps:step,expectedAssertion:row.expectedAssertion??null,independentFailures:failures});
  }
 }
}
assert.equal(traces.filter(t=>t.expectedAssertion===null).length,35);assert.equal(traces.filter(t=>t.expectedAssertion!==null).length,8);assert.equal(inputs,268);
console.log(JSON.stringify({result:'passed',node:process.version,reports:names,sourceHashMatches:hashes.length,normalWitnesses:35,mutationTraces:8,inputFacts:inputs,enabledEdges:edges,traces},null,2));
'@ | node --input-type=module
```

### 最终输入摘要与退出状态

| LF 输入 | SHA256 |
| --- | --- |
| handoff/core.mjs | a7669d656b26dc8297971c2949ef5c6ceb23f657842b9169e77d200da1522ab9 |
| handoff/checker.mjs | 5452849bcd83bec5d013e064fa27758a524d3f48cfbff15234e2f895773c5c64 |
| handoff/scenarios.mjs | db63d8a675eb10b1cfe395b28c799e096cca238426eed8f00a8ec844b65ce497 |
| handoff/run.mjs | 12c656456a37f3c2af3a2d409912408815b3d575746da131b44c9cccc9d0e053 |
| handoff/model.test.mjs | 1be0b73131e50292812925c729f357f3ca247278204261c0305a8c000459b732 |
| handoff/configs.json | 5a0aa69a10dc2d5f222fd98a1a56461c8c6170bd3ebe48e105df21f958bef0f8 |
| handoff/README.md | 5cd702981d522eabb61917f944051c7dbeae8887903650a94faa92881922f8db |
| consensus-state-machine.md v0.1.1 | 6a984dce361287a21199cfe78574afb8521ad40de7e4ec716698addf31a91cb1 |
| consensus-model-spec.md v0.1.1 | 24356c7efb3ea0e3ac6ae6010fbd04cd0ca251a99cb724f00fe7a5cc9e6c7a1e |
| handoff-contract.md draft 0.1 | fd03dda78a541aebdb6c1db40db24d8235b85baf2036e1c47a124a9be158519c |

表中七个 handoff 输入均在 tests/models/consensus/handoff，三个规范在 docs/protocol-freeze。早期 WIP 和修复快照摘要按其实际运行版本保留，不用上述最终摘要覆盖历史事实。

本代理所有 Node 子进程均已实际退出；另执行 Get-CimInstance Win32_Process 只读筛选 handoff/run.mjs 或 handoff/model.test.mjs 的 Node 进程，返回空集（active count 0）。没有启动安装/真实链/手机操作或全局后台服务；没有清理未知进程/他人文件。

窄 AI 工程审查结论：在上述固定输入、可信 typed 证书/执行/H0、单宿主、完整原子/不回滚存储及独占前提下，指定正常图的局部 I04/I05/I08/I09/I10/I11 谓词和记录轨迹相符；两个恢复拒绝缺陷、malformed end-state/unknown ID 处理及 typed-validity oracle 观察宽度已补真实验证。没有未报告的模型入口必修项，但 **完整 F1/跨模块共识组合、真实 Sign/I03/锁/Safe1/EXIT/Pacemaker、密码学与 F2、真实执行/账本/存储/异步代际、任意非法派生集合/F4/F5、全同步/长程信任、其他高度/调度/平台与专业审查均未闭合**。本记录不能用于批准协议冻结、production 或资金能力。

