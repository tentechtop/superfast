# 原生恢复两段跨作者工程复核

2026-10-16，MANAGER-NODE-009。复核者是节点基础设施作者，未参与这两段钱包C实现。这里完成独立源码阅读和少量新公开事实验证；没有发现合同范围内需要提出修复的可复现代码缺陷。该结论不等同于外部具名专业、侧信道、完整钱包或资金批准。

## 精确版本与范围

最小段closure：`docs/progress/evidence/native-recovery-provider-2026-10-15/closure.json`，batch `NATIVE-RECOVERY-PROVIDER-MINIMUM-20261016`。完整段closure：`docs/progress/evidence/native-recovery-full-2026-10-16/closure.json`，batch `NATIVE-RECOVERY-FULL-20261016`。原closure副本及37项逐项核对在本目录；31项当前原字节吻合，5项共享构建文件取已存在且完全匹配旧hash的before快照，1项漂移只记录、不纳入已审源码：`scripts/check-node-infra.mjs`。

已锁定并阅读：两段 `.c/.h`、payload `.c/.h`、profile描述/digest、原nsp provider `.c/.h`、两个版本CMake/minimal配置/lock/acquire、完整段生产与测试目标分离。库内实际补读libsecp seckey tweak-add及其scalar清理、MbedTLS PBKDF2-HMAC实现/退出清理、utf8proc低层分解与重排。435个依赖文件核对的是固定hash，不声称逐行审计全部第三方库。

核心hash：provider.c `ffee9af4f32df87029e7f485ee15cb71c96696fa3357f9958917fcf5827089d5`；provider.h `b6ea002cb4fa43b483560c7067aaf01c6834a16588561c7c4225b36154f2bfd6`；full.c `9a11a5336d10ff30d51d0f151215b3ba3afd9920d8b48916afe6f16759265408`；full.h `c544d7d6c6d4ee2703b4c20a8236f6babccc1abe54e5888879056a91d75d7a13`。可复核源码在 `locked-source/minimum/` 与 `locked-source/full/`，行号以这些原字节副本为准；未拿当前WIP替换旧版本。

节点runtime60份在开始与结束均按原manifest核对，不改动。未阅读/评判正在实施的native host、JNI/noBackup、手机或真实秘密流程；未编辑钱包、原测试、根配置、全局交接或冻结manifest。

## 合同逐项判断

| 关注点 | 独立源码阅读与依据 | 新事实/限制 |
| --- | --- | --- |
| 精确路径/索引/IL | provider.c:55固定五层；67拒绝hardened最终index；74主HMAC；78拒绝master 0/≥n；98仅seckey tweak-add，无跳号循环。已读固定libsecp `src/secp256k1.c:684-710`、`eckey_impl.h:57`：IL=0可保留父key，≥n overflow或结果0拒绝，term/sec清理 | 独立参考核对索引13、2147483646；hardened最终index拒绝。没有为数量重复作者72身份或稀有IL seam套件。依据[BIP32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki)的数学规则，用户选定的精确索引合同在无效child时直接失败 |
| 公钥/地址 | provider.c:83-94使用非压缩公钥压成33字节消息，child按大端；最终109-111只发布公有identity，legacy Keccak处理public[1:65]末20字节；profile对应原LF描述SHA | 新参考独立计算7个公钥和地址；未调用作者Python参考或读C结果填期望。参考计算先自检SEC2生成元/阶及两个Keccak已知值；[SEC2](https://www.secg.org/sec2-v2.pdf)、[Keccak说明](https://keccak.team/keccak_specs_summary.html) |
| pure NFKD/Unicode15 | full.c:49-104仅STABLE/DECOMPOSE/COMPAT；逐scalar真实parts[32]预检精确UTF8预算，完整decompose前needed≤normalized_bytes≤1024；读锁定utf8proc的分解/重排，不使用map、IGNORE、COMPOSE、CASEFOLD或stream-safe转换 | 新U+1E030→U+0430事实取官方15.0.0固定文件一行；显式CGJ、31 nonstarters、canonical排序均比较独立期待身份。原始官方文件SHA及选中行保留。[UAX15](https://www.unicode.org/standard/reports/tr15/)区分归一化与插入CGJ的Stream-Safe处理；没有重新运行95,370列对照 |
| 原口令/UTF8/checksum | full.c:167-194先预算/owned复制、严格非NUL UTF8、NFKD英文词/空格/词数/checksum，再把原始passphrase存入material；195-218重新规范助记词及口令，固定salt/2048轮/64字节 | 7组导入均验证原口令逐字节不变；包含首尾空格。overlong/surrogate/超Unicode/截断/NUL、checksum拒绝且固定输出全零。期望PBKDF2来自stdlib与[BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki)及其[官方引用向量](https://raw.githubusercontent.com/trezor/python-mnemonic/master/vectors.json)，不是新C输出 |
| 预算/扩展 | valid_limits为两项1..1024；输入预算先于复制，规范输出预算先于整串分解；decode_mnemonic最大264bits填33字节packed，entropy≤32，salt≤8+1024 | 新1024字节正常pass、1025输入拒绝、U+FDFA输入3字节但分解超3预算拒绝；原值和输出缓冲都是实际live/disjoint对象，没有制造C指针UB |
| owned缓冲/清理 | provider.c:114-118清理seed/blind/scalar/chain/MAC/message/pub/identity；full各done清理owned、normal、packed/digest、salt/seed/material，失败out整个结构清零；payload vr_clear使用volatile，nsp销毁在provider销毁后清理preallocated memory和scalar对象 | 新失败路径检查整个固定输出（含padding）为0，成功material由探针显式clear。没有证明寄存器、编译器/OS副本、swap/core dump、物理擦除或常数时间；UTF8/词典路径可变时间仍是已声明限制 |
| 取消/期限 | nr_monotonic_ms同一CLOCK_MONOTONIC；provider每层和最终发布前检查；full在阶段、normalization循环、KDF前后、最终identity后检查，并清理拒绝结果 | 新原生atomic预取消与同钟deadline0探针通过。KDF内部2048轮无callback，源码只支持返回后拒绝/清理；本次没有重复作者晚期限/phase hook套件，不把已有作者证据当本次新实验 |
| payload/权限/JS边界 | payload.c:32-78验证profile/index/长度/UTF8结构，full.c:252-259解码后派生；没有AEAD认证、metadata公钥/地址授权判断、JNI、JS字符串、网络或日志接口 | 新探针故意使用错误但内存合法的metadata公钥/地址：结构派生返回真实公开身份；index不符才结构拒绝。结果符合现有合同，说明它不能代替宿主认证/派生身份核对。未发现越权代码，但未审host，不能批准其集成 |
| 锁定构建/测试隔离 | full CMake:17-50固定tree，84固定英文词表，100生产目标与104独立测试目标分开，NR_PUBLIC_TEST仅测试库；旧minimum版单独读取历史快照 | 独立重查435依赖文件、18个closure二进制hash；两ABI×两版本生产archive的defined符号均无nr_test_/nrf_test_。新探针链接匹配closure的生产archive，不链接测试库；未运行原72/101/95k或AEAD/store套件，未运行remote CI |

## 独立探针的实际证据

`facts.py` 先生成 `public-facts.json`/`public_facts.h`：stdlib PBKDF2/HMAC，新写SEC2 affine运算与Keccak-f参考，明确不导入作者参考、不读取C结果。公开向量JSON原始副本、SHA及官方Unicode15选中行保留；没有真实用户材料或凭据。新参考不是生产密码实现，只用于公开资料对照。

`verify.cjs` 的11条命令退出0，实际输出 `REVIEW_PROBE cases=30 failures=0 public_only=1 production_archive=1`。7组新端到端身份与23个相应结构/拒绝检查按具名结果计数，不把清零的每个字节当独立测试。详细数值以probe.c和raw为准。

执行 `runs/2026-10-16T01-38-17-394Z/`，命令/原stdout/stderr、事实及探针hash、依赖/二进制hash全保留。生产archive `c7ca6596626609117704b8033e293e9047c136bdf49697013f4f1616b98639c8`；新ELF `98167bd727acec37a0b428502513ee76d2f3219940c2abd9ec46b8559eb5bc3c`。既有NDK27.1/API24静态x86 Bionic程序在WSL Linux内核实际执行，现场 `/tmp/superfast-recovery-cross-review-Tjng7U` 保留、无后台进程；没有安装工具链，没有运行真机或Windows目标。

探针辅助准备的环境失败单独保存setup-notes：可选Python库不存在（未安装，改用stdlib/独立参考）；首次读取多语言公开JSON用了Windows默认GBK而失败，随后明确UTF8成功；web reader不能打开Unicode固定URL，实际选中资料使用已有官方文件并核固定原始SHA。均不是候选C缺陷，没有把失败当通过。

## 发现、集成观察与未验

可复现候选代码缺陷：**本次范围内未发现**。没有源码修复请求，不据此扩大钱包/资金权限。

需集成者保留的观察：完整段closure中 `scripts/check-node-infra.mjs` 已有后续漂移，未取当前文件充当当时已审版；它属于全局CI集成范围，本次不审WIP、不刷新其closure。旧minimum的五项构建文件已从匹配hash的历史快照读取，与full构建版明确分开。

允许继续后续集成审核时，也须保留：plain payload只结构、真实宿主先认证容器并核对身份；caller负责原生CSPRNG blind、稳定live/disjoint缓冲和成功material销毁；KDF不可即时抢占；volatile wipe不是全部内存/物理清理证明。没有测试非法地址、重叠或数据竞争来制造UB发现。

未验：Android runtime/App UID/实体手机、ARM64执行、真实秘密/CSPRNG/熵输入、宿主生命周期/JNI/noBackup/Keystore/AEAD认证、逐笔签名、资金闭环、全部provider失败注入、物理内存与timing/side-channel/编译器审计、CVE扫描及remote CI。当前没有具名专业/完整安全/冻结批准。节点60份保持稳定，不解除P2P/共识/资金等阶段前置。
