# 钱包与节点的完整签名封装衔接

版本 0.1.0，draft，F2/F3/F8 / M0.04，2026-10-13。本批填补钱包共享模块尚不能读写节点 accountproof 完整封装的缺口；复用既有 unsigned codec、公开签名事实和 Go 恢复验证器，不再做独立诊断 APP，不增加资金规则、私钥、设备签名或 RPC 接受。生产 suite、完整冻结、可信账户/模拟、逐笔原生签名、耐久账本/提交与回执仍未完成。

## 唯一字节契约

严格沿用 [完整签名候选](account-proof-candidate.md)：ASCII SFTXSEN1（8）+ version u16 LE=1 + suite u16 LE=1 + rawLength u32 LE + 完整 SFTXPRE1 raw + signature65。raw 仅 317 字节 NativeTransfer 或 285 字节 CloseAccount；完整包恰为398/366字节。签名为 r BE32、s BE32、yParity U8；0<r<N、0<s<N、s<=floor(N/2)、parity只0/1。未知版本/suite、DER/27/28 v、header、长度及尾随均拒绝，无自动正规化/降级。

生产地址与密钥派生没有据此选定。客户端只按该已知候选进行语法和 canonical scalar 检查，不能通过标量合法推定签名恢复匹配或资金授权。真正恢复验证由既有 Go accountproof 完成，只输出公开密码学 Match；它也不认证链、余额、有效nonce、已应用结果或本笔用户动作。

## 共用客户端接口

`UnverifiedAccountEnvelope {version:number,suite:number,raw:Uint8Array,signature:Uint8Array}`，严格4个自有枚举 data 字段，普通/null prototype；无 getter、额外或symbol字段。所有bytes遵守既有 unsigned codec 宿主边界，不接受 Shared/resizable/detached、DataView、Proxy或自定义属性访问。调用方输入和每次解码的raw/signature均独立拷贝。可信realm初始化是边界，不能声称隔离同realm恶意依赖。

- `defaultAccountEnvelopeLimits(): {maxInputBytes:398,maxOutputBytes:398}`；严格两字段正整数<=398，可收紧。零值和未知字段拒绝。
- `encodeAccountEnvelope(envelope,limits): Uint8Array`：预算配置、HOST_ENVELOPE、VERSION、SUITE、raw宿主与长度、输出预算、既有raw独立解码、signature宿主/65长度、R_RANGE/S_RANGE/HIGH_S/RECOVERY_ID，然后组装完整新拷贝。不签名、不计算ID、不返回已接受状态。
- `decodeAccountEnvelope(bytes,limits): UnverifiedAccountEnvelope`：预算配置、bytes宿主、input预算、TRUNCATED(<16)、DOMAIN、VERSION、SUITE、RAW_LENGTH、TRUNCATED/TAIL长度、既有raw独立解码、R_RANGE/S_RANGE/HIGH_S/RECOVERY_ID，然后返回冻结外层及独立bytes。maxOutputBytes仅限制encode实际输出。
- raw解码错误固定 `INTENT_<旧已知code>`；错误不带输入、地址、签名或provider文本。新拒绝码为 LIMIT_CONFIG、HOST_ENVELOPE、HOST_BYTES、LIMIT_INPUT、LIMIT_OUTPUT、TRUNCATED、DOMAIN、VERSION、SUITE、RAW_LENGTH、TRAILING、SIGNATURE_LENGTH、R_RANGE、S_RANGE、HIGH_S、RECOVERY_ID、INTENT_LAYOUT，以及固定旧intent前缀码。

数组外层readonly/冻结不令Uint8Array内容不可变；复制保证无跨调用别名。没有Sign、confirm、consume、AcceptedTransaction、TrustedState、AppliedState、simulation、广播或网络入口。两端可复用该同一模块，产品资金路径在前置通过后接入。

## 本批验证范围

复用旧公开 account-proof-v0.1.json 事实核对新 TS 的完整 bytes/拒绝分类与宿主/预算/拷贝边界，不运行旧suite。由新 TS runner 输出实际处理的完整 packets，再在实际 Linux Go 进程使用原accountproof恢复验签/地址匹配、digest及candidateID；固定公开事实和密码学失败不混成codec失败。记录TS→Go实际资料、原始命令、源码/provider/ELF与结果关联；不启动旧链，不生成/读取真实秘密，不重新做诊断APK或覆盖用户API与钱包。

上述只关闭完整封装客户端与已有恢复器的衔接前置。nonce、代际、费用和账户原子提交仍复用Plan/store并等待可信状态/持久提交/完整链；钱包创建/导入、设备签名与实际转账回执仍是下一主线，不能将本批密码学匹配称为业务跑通。
