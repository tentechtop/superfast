# 完整账户封装与真实签名恢复候选

`F2F3-ACCOUNT-PROOF-20261012`，M0.04。2026-10-12 开始实现与独立资料生成，2026-10-13 恢复并完成实际验证。新隔离模块实际 Linux **7 组 / 85 PASS**，独立 **70 案例（7 正、63 拒）/4 完整封装/16 字段篡改/6 数学锚**，另检查 **1528 个 proper prefix**。13 条正式命令全部退出 0，15 个源绑定保持稳定。

本批只完成完整公开字节的真实 secp256k1 恢复及 sender 控制匹配，不选择生产资金协议、不提供 Sign/密钥/用户签名许可、不验证链上余额或执行账户交易。节点仍为只读运行服务，完整冻结与专业门槛保持未完成；Windows 交付不恢复。

## 实现与来源

- `tests/protocol/account-proof-candidate/proof.go`：复用旧 accountwire/Borsh，严格处理 SFTXSEN1 完整封装、SFTXSIG1 签名摘要与 SFTXID01 候选 ID；先预算/固定头/长度/旧 raw，再 r/s 范围、low-s、parity、真实恢复和完整 sender 地址匹配。失败零 Match/固定错误码；私有状态及每次 Snapshot 独立复制。
- `go.mod/go.sum/README.md` 与 `docs/protocol-freeze/account-proof-candidate.md`：锁定隔离 provider、完整候选字节及权限边界，节点模块依赖保持原状。生产 suite/hash/envelope、助记词及原生/EVM nonce/代际关系仍须集中冻结。
- `account_proof_reference.py` / `account-proof-v0.1.json`：另一作者仅从书面合同及旧 raw 资料生成独立事实，复用既有 py_ecc 8.0.0 签/恢复，使用测试专用 stdlib Keccak；公开 scalar 1/2 是数学测试常量，不是实际钱包秘密。空/abc、两公钥及两地址共六个 literal 锚。
- `proof_test.go`：外部 package 的独立 typed loader，完整 contract/16 项 layout/全部字段 presence、6 literal 锚、所有成功 Snapshot 字段、拒绝优先级、失败零值及 16 字段篡改。四个完整对象的全部 prefix、输入/各 Snapshot/复制 Match 的不别名，以及 32 次独立并发调用。

参考 sol 的完整消息序列化后验签分层；其 Ed25519、Base58 公钥地址、首签名 ID 与本机 TTL 不复用，不读取旧网/凭据。具体公开 provider 依据已链接在候选规范中。

## 真实验证与耐久证据

`final-native.json`：2026-10-13 00:58:54.538–00:59:47.919 UTC；格式/语义保持、Python 固定重放、Go 版本/显式 Linux 环境、模块 checksum verify、gofmt、vet、实际 deps、ELF 编译/build info、WSL uname 与新模块实际运行，13 命令全 0。只运行新模块，不重播旧 Go/Python/Node/Hermes 功能套件。

ELF `.build/ap-1791853134537/accountproof.test`，6407841 bytes，SHA256 `455bc7a24ddf880087047b1f89f4270727b03eda583c2b02baad8ef273ddac03`，ELF64/LE/amd64。在既有 Ubuntu-22.04 WSL 真正执行；无 fail/skip。并发调用分项不是 race 或性能验收；Windows host 仅使用现有 Go 交叉构建 Linux，没有 Windows 产品或工具链安装。

实际 Go list 保存 150 个载入 package 的源文件摘要，其中 11 个 non-standard package /44 个实际文件，含新模块、旧复用包、Decred v4.4.0、x/crypto v0.33.0 与 x/sys v0.30.0；SDK/编译器身份与生成 ELF 分别记录。Decred ISC 与 Go crypto BSD 许可证保留并审查，生产 provider 尚未选定。

Python `generation-command.json` / `generation-python.json` / 完整 source/corpus snapshots 与 raw 保存唯一初始生成。`final-python.json` 是同一固定资料的正式 replay，不再生成；记录实际 127 个 runtime 文件和 executable 原字节摘要。初始与格式化 JSON 语义完全相等；二进制 executable 的身份采用 rawSha256，不能用其文本 LF 摘要替代。

初次 `dependencies.json` 实际退出 1：sum.golang.org 的 go.mod lookup EOF。`revised-dependencies.json` 三个模块退出 0：保持 sum.golang.org 的信任键，通过 goproxy.cn checksum relay，未关闭下载验证；保存每个 Sum/GoModSum、Info/GoMod/ZIP 原始摘要，go.sum 六行相符。正式 offline 编译仅使用已经取得并校验的缓存，再执行 `go mod verify`，不由离线 GOSUMDB=off 推定供应链免检。

此前实现中断，current 已 active 而生成 NEXT/MILESTONES 仍为旧视图；2026-10-13 接手 handoff:check 因此实际退出 1。核对本批八个新源及 CI 增量后继续正式验证，失败观察保留，收尾 sync/check 才恢复一致。期间只读查询误把 rg 当 PowerShell cmdlet 加 ErrorAction，未修改源或运行功能。

## 审查、CI、状态和接续

`source-review.json/md` 独立审九个 code/config 路径；`engineering-review.json/md` 独立核对源/raw/provider/ELF、实际运行与 Python 生成→正式阶段关联。均不重新执行功能套件；AI 工程审查不等于具名专业批准。

CI 只增加新 reference/证据上传和 Linux 新模块检查，已有 Python 环境复用；远程 CI 未执行。本地结果不替代 Android/iOS 原生安全签名、设备本笔确认、真实通信/账本、可信模拟或资金执行。

八个新 F3 draft →候选 0.26.0 /209 条，旧 201 条版本/状态/LF 摘要保持。完整 41 pending、ready=false，M0.04 in_progress / not_release_ready；没有完成的 M0 里程碑，故不创建完成 commit/tag。用户每完成里程碑版本管理的要求继续适用。

收尾源/原始流/产物/阶段/旧条目保护与格式、source、freeze 拒绝、handoff sync/check 见 `final-closing.json`。下批集中真实账户状态/可信模拟及详情绑定、生产签名/派生/设备门槛与原生/EVM 序列，再按完整冻结依赖接生产账户原子执行，不重复本版已通过案例。
