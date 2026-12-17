# F2 证书布局与验证契约候选 0.1.0

日期2026-10-12，`draft`。此文件集中 QC1/QC2/TC 的候选完整对象与验证前置；**没有完整serializer/真实BLS/证书执行证据**，不能接受证书、最终确认或链上资金。既有 [三命题preimage](encoding-layouts-v1.md)、[ID](consensus-identity-v1.md)、[位图](complete-message-layouts.md) 均保持旧固定源。独立工程和专业审查not_run。

## 1. 候选对象字节

开发者提出外层header：8 ASCII字节 `SFCCER01`（hex `5346434345523031`），u16LE formatVersion=1，u8 kind（QC1=1、QC2=2、TC=3），u16LE suiteTag=1。header共13字节。未知magic/version/kind/suite拒绝；suite=1指 [MinPK/PoP候选](bls-suite-v1.md)，不依据本地配置切换签名套件。不是已分配P2P dispatch ID，不暗改旧F1 C_H。

设可信完整生效集合有N>0成员，B=`N//8+(N%8 !=0)`。signerBitmap是已有规范Borsh bytes：u32LE B和B字节，零padding、相同集合排序。固定signature为96字节的规范G2载体；长度正确仍须点/子群/非identity/PoP/实际验签。所有字段按表串联，无隐式padding、自动排序或JSON封装。

| 对象 | header后依次携带                                                                                                  | 候选总长 |
| ---- | ----------------------------------------------------------------------------------------------------------------- | -------- |
| QC1  | PREPARE preimage（251）；bitmap（4+B）；aggregateSignature（96）                                                  | 364+B    |
| QC2  | COMMIT preimage（283）；本阶段bitmap（4+B）；aggregateSignature（96）；完整QC1，包含自己的header/命题/bitmap/签名 | 760+2B   |
| TC   | EXIT preimage（219）；bitmap（4+B）；aggregateSignature（96）                                                     | 332+B    |

QC2内QC1是精确inline对象，不添加另一层动态bytes前缀。N由同一可信历史集合确定，不能由对端自报N或bitmap最高signer推定。QC2两阶段bitmap和signer子集允许不同，均对同一完整集合分别验签/严格计权；不能只验证第二阶段。STATUS/块/父证明未塞进TC或QC1，完整DECIDE不是裸QC2。

这些偏移/宽度仅为候选计算，没有Go/RN/网络字节结果；机器契约中的byteVectors与wireImplementation仍not_run。大集合的bitmap/证书超出单对象参考工具帽时保持资源不足，不缩小N/W。协议对象限制、分片承诺/重组/按需取回与外层帧仍须F2/F7；不能用公式推出全规模已可传输。

## 2. 验证步骤和输出权限

机器可读前置/待验案例见 [certificate-validation-contract.json](certificate-validation-contract.json)。未来实际入口按如下顺序收敛，错误或缺依赖均无签名/状态提交副作用：

1. 校验输入/嵌套/总资源与精确字节；拒绝未知域/tag/version、截断/尾随/padding/规范编码错误，取得固定命题与bitmap。解码结果只是待验对象。
2. 从可信父最终状态/历史规则与生效集合认证Context、setDigest、成员/权益/key生效关系，不能以当前在线列表或NewSnapshot自报参数代替。缺可信历史返回依赖未完成，不能返回verified。
3. 唯一解析规范成员key/注册PoP事实，拒绝identity/曲线/子群/规范编码错误及重复别名/权益双计；标准PoP和网络注册权限分别验证。明确选择签名套件/完整应用message，拒绝签名换PoP或prehash替换。
4. 从完整集合获取W、canonical bitmap获取唯一Y，严格3Y>2W；离线/反应慢仍在分母。任一阶段不足不能构成该阶段QC；Crypto/weight两个条件都必须通过。
5. 对合法签名点和经过PoP的实际公钥执行同message聚合验证；不同STATUS内容不套用此入口。未知实现/原生验证/缺PoP继续失败或依赖未完成，不允许`verificationSkipped=true`或通用验签回退。
6. QC2独立验证嵌入QC1及第二阶段；完整Context/view/block相同，COMMIT.prepareID等于规范QC1 PREPARE的ID。更换signer附件不改变命题ID；proof字节不成为锁ID。另一上下文/view/块、未验证的QC1或仅有引用而未取回不授权第二票或最终确认。

结果区分待验/缺依赖/拒绝和已核验证书种类；不得以一个布尔“verified”混同位图、密码学、最终性或已应用状态。即使未来完整ValidQC1也仅满足F1锁/投票的一个前置；ValidTC仅支持相应view入口，不最终确认。未来ValidQC2仍须验证完整块/父最终证明/历史规则/执行承诺，并按F1/F7原子提交后才能更新最终/已应用结果。此批没有发出上述verified结果的运行入口。

## 3. 依赖与测试矩阵

契约至少包括：未知套件/格式、规范点长度/编码/identity/曲线/子群、缺失或错域PoP/rogue key、重复key/权益、空signer/错padding/集合、完整分母及恰好2/3、跨网络/chain/genesis/height/rules/set/parent、阶段/message/prehash替换、QC2错误关联/未核验QC1、STATUS误聚合、仅裸QC2/TC试图finalize、缺父/执行/耐久/分片数据等。每个目前均标not_run；描述案例存在不是实际攻击向量通过。

库必须证明完整PoP包装/规范点验证和参数兼容，锁定依赖并通过原生/独立向量/审查，才允许实现实际验证入口；库源码能力调查见套件文档。KeyGen/salt/key_info、canonical keyID/完整点格式与注册/退出/轮换历史、F4唯一权益、分片/总资源/真实通信、完整DECIDE/F1上下文协调和组合、专业审查全部仍开放。执行者可推进独立规范/验证工作，不能借未闭合前置进入账本/钱包资金。
