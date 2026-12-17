# F1/F2 完整共识上下文绑定候选

版本 `0.1.0`，draft，M0.04，2026-10-14。纯组合包
`superfas-node/internal/protocol/contextbinding` 复用既有 contextwire/contextid，
不给生产主进程、网络、签名或证书接入。它只把规范声明与调用方**未认证的**
expected Context 完整绑定，不把相等、ID 或 bool 当作真实投票/资金授权。

## 固定输入、接口和顺序

```go
BindPrepare(expected contextwire.Context, valueBytes []byte) (BoundPrepare,error)
BindCommit(expected contextwire.Context, commitBytes,prepareBytes []byte) (BoundCommit,error)
BindExit(expected contextwire.Context, valueBytes []byte) (BoundExit,error)
(BoundPrepare).Snapshot() (PrepareProjection,bool)
(BoundCommit).Snapshot() (CommitProjection,bool)
(BoundExit).Snapshot() (ExitProjection,bool)
```

完整 expected 七字段为 NetworkID[32]、ChainIDLE[32]（完整 uint256 LE）、
GenesisHash[32]、Height u64、RulesDigest[32]、SetDigest[32]、ParentHash[32]。
使用 whole struct equality，不遗漏 chainID 高位，不用节点地址、height、规则或
部分域相等替代全部字段。expected 来源未证明，不接受外部 verified/approved
布尔替身。零标识、高度或 view 只是旧 codec 允许的语法，不发明额外可信性。

输入预算保持旧 contextwire.MaxBytes=283，超限先调用旧 decoder 的长度拒绝而
不复制巨量 bytes；有界输入先独立复制再由旧 decoder 严格完整解析。没有新
格式、哈希、宽松 fallback、迁移、截断或额外后缀。

- Prepare：旧 DecodePrepare → 全 Context==expected → 旧 PrepareID → 私有绑定。
- Exit：旧 DecodeExit → 全 Context==expected → 旧 ExitID → 私有绑定。
- Commit：旧 DecodeCommit → 旧 DecodePrepare → commit.Context==expected →
  prepare.Context==expected → 旧 MatchCommit → 旧 CommitID/PrepareID → 私有绑定。
  完整 prepare 的 view/block/规范 ID 由旧 MatchCommit 与 commit 精确关联。
  不要求调用方另给 expected view/block，不在此组合发明命题/证书资格。

每步失败返回整个零 Bound 值，不泄露部分解码。输入不修改，不保留 caller slice。
调用期间不允许并发写输入；后续 bytes/expected/返回值改变均不影响私有绑定。

## 私有绑定与完整公开投影

Bound 类型没有公有构造数据、setter、Sign/Verify/Permit/Certificate 或原始成员
对象。复制 Bound 共用只读 private data；零 Bound 的 Snapshot 返回整个零投影
和 false。true 只说明存在绑定的数据，不说明认证、证书、签票资格或提交权限。

PrepareProjection 为 ValueBytes 独立 slice、Value contextwire.Prepare 完整值、
PropositionID contextid.ID、Meaning=`unverified_prepare_context_binding`、
Trust=`unverified_given_context`。ExitProjection 同字段，Value 为 contextwire.Exit，
Meaning=`unverified_exit_context_binding`。

CommitProjection 为 ValueBytes/PrepareBytes 各自独立 slice、Value contextwire.Commit、
Prepare contextwire.Prepare 完整值、PropositionID（CommitID）、PreparePropositionID
（PrepareID）、Meaning=`unverified_commit_context_binding`、Trust 同上。
数组/结构体为值，每次 Snapshot 的所有 slices 独立复制且不互为 alias。
ID 全部只调用旧 contextid，不选择新的算法/域或把 COMMIT 关联称为有效 QC2。

输出无签名、聚合证书、成员资格、票权、Funds/Vote/Signing/Verified 权限 bool，
也无最终确认、可信链或状态提交对象。绑定可以作为后续组件的语法前置；真实
签名、历史有效集合、stake snapshot、TC/QC 验证、Safe1 和耐久签票另行验收。

## 固定错误与新消费者资料

Error 只有 Code；Error()=`contextbinding: `+Code，不保留原始输入/路径/底层文本。
decoder 错误为 PREPARE_、COMMIT_、EXIT_ 加旧 contextwire.Code；非预期类型为
DECODE_INTERNAL。域不相等为 EXPECTED_CONTEXT。旧 MatchCommit 拒绝为
LINK_CONTEXT、LINK_VIEW、LINK_BLOCK、LINK_PREPARE_ID；异常为 LINK_INTERNAL。
旧 ID 意外失败为 ID_INTERNAL。编码格式版本/phase/length/limit 的旧顺序保持。
Commit 双域不一致先 EXPECTED_CONTEXT，不绕过 given context 去只验证两值关联。

独立 JSON 资料格式为 `superfast.f1.context-binding-vectors.v1` / `0.1.0`，每个 case
固定 id、operation、expectedContext、valueHex、prepareHex、expected。operation
为 prepare/commit/exit；非 commit prepareHex 为空字符串。expected 含 ok、errorCode、
projection；成功 code=null/projection 完整，失败 code 固定字符串/projection=null。
expectedContext 为旧七字段 lower camel，bytes 用完整小写 hex，Height 规范 u64
十进制字符串。完整 value 按旧 schema：version、context、view/blockHash（Prepare）、
另加 prepareID（Commit）或 targetView（Exit）。Projection JSON 为 valueHex、value、
propositionID、meaning、trust；Commit 另有 prepareHex、prepare、preparePropositionID。
所有语义字段必需，不从 missing zero/false 自动补齐期待。

新 binding_test.go 使用 CONTEXT_BINDING_VECTORS 路径消费独立资料，完整逐字段
比较，覆盖七域逐一变化、chainID 全高位、跨 network/genesis/rules/set/parent/height、
未知 phase/version、完整长度边界、commit 的 view/block/PrepareID 关联拒绝、零值/
输入与 Snapshot 复制和并发只读调用。调用旧库不重跑旧 codec/ID 套件。
作者仅格式化，根执行新 vet/交叉编译/实际 Linux 消费者并保存精确源码/命令/
结果。文档或源码存在不预填通过，不变更旧软件版本、生产节点依赖或业务门槛。

本候选未验证可信 expected 来源、真实 signer/PoP/TC/QC、权重和历史集合、完整
共识安全/活性、网络收发、原生耐久签票、钱包资金、性能、其他平台或专业批准。
