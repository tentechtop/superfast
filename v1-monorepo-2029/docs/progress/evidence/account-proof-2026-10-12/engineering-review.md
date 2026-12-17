# account-proof 独立工程证据核对

2026-10-13，独立 AI 工程审查者 `/root/proof_evidence_finish_review`。状态 **passed，仅本节证据范围**，未解决发现为空；`professionalApproval=false`。机器记录见同目录 `engineering-review.json`。

本次只读检查 AGENTS、AI_HANDOFF、候选合同与必要来源/原始流/加载资料，不执行功能套件、build、Go、Python 或 ADB，不修改被审源码。源码行为审查由另一独立 agent 单独完成；旧 201 registry 的机械闭合交给 root guard，不重复全库核对。

- `final-native.json` 的 15 个 `path/sha256LF` 与当前源码一致；13 个实际命令退出码均为 0，无进程错误或 signal。最终、初次与修订依赖、初次 Python 共 36 条原始输出流逐条核对字节数和 raw SHA-256。
- 实际 ELF 为 `.build/ap-1791853134537/accountproof.test`，6,407,841 字节，raw SHA-256 `455bc7a24ddf880087047b1f89f4270727b03eda583c2b02baad8ef273ddac03`。直接检查 ELF64、little endian、x86_64 标识；已保存构建信息为 Go 1.24.6 / Linux amd64 / CGO=0 / trimpath。实际 WSL Ubuntu-22.04 运行原始流有 7 个顶层、85 个 PASS，无 FAIL/SKIP，尾部 PASS。70 个固定事实为 7 正向、63 拒绝，4 个完整 fixture，全部正确前缀检查共 1528 次；这些计数也由固定资料和必要测试循环核对。
- 实际 `go list -deps -test -json` 原始流包含 150 个包；11 个非标准包的 import path、module、目录及实际文件集合与报告相符，44 个载入文件逐条 raw 哈希一致。Decred secp256k1 v4.4.0、x/crypto v0.33.0、x/sys v0.30.0 的六条 go.sum、info/mod/zip 原始绑定及实际 provider 版本一致。记录的 `go mod verify` 退出 0、输出 `all modules verified`。实际 LICENSE 分别是 ISC、BSD 三条款文本，文件绑定保存在 JSON；本次不重复逐文件核对 Go 标准库。
- Python 初次生成发生于 2026-10-12，保留 `--generate` 命令、生成报告以及 exclusive 源码/资料快照。2026-10-13 正式命令没有 `--generate`，模式为 `fixed-corpus-replay`；`final-native.python` 与正式 Python 报告一致。生成源码快照与当前源码字节一致，生成/格式化前/最终 corpus 的 JSON 语义一致；87978→87924 字节只改变排版，原始哈希各自保留。两个阶段各 127 个实际加载文件及 Python executable 的 raw 哈希一致；二进制使用 rawSha256，文本归一化字段不承担二进制来源判断。
- 初次 `dependencies.json` 的单条 secp 下载因 sum.golang.org HTTPS EOF 退出 1，失败历史保留；修订三条下载全部退出 0。修订 helper 使用 `sum.golang.org https://goproxy.cn/sumdb/sum.golang.org`，仅改变传输镜像，Go 的 sum.golang.org 信任名及已知信任键保持一致，没有在下载阶段关闭认证。最终构建另以 GOPROXY/GOSUMDB=off、`-mod=readonly` 复用已下载并校验的缓存，不能把离线构建描述成新的联网认证。

`uname/runtime` 的非空 stderr 是相同的 132 字节 UTF-16 WSL localhost 代理提示，两条命令均退出 0。Python `atUtc` 值保留 ISO8601 `+08:00` 偏移，换算的时刻位于对应 UTC 命令窗口内。

本结论仅支持隔离 account-proof 候选证据关联。它不选择生产 suite/hash/地址/envelope，不产生 AcceptedTransaction、SignPermission、SimulationSuccess 或 AppliedState；不认证账户/nonce/费用/关闭、可信模拟、设备逐笔确认、账本、广播或最终确认。Android/iOS、钱包安全存储与资金执行、完整 F1–F8 冻结及具名专业协议/密码学审查保持未完成。Windows 交付继续取消；Windows 主机的 Linux 交叉编译不构成 Windows 产品验收。
