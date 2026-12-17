# 原生密文持久化前置 · 2026-10-15

`native/wallet-custody/store` 已复用原 SFVAULT1 codec 与任务日志原子发布，实现仅创建和读取的原生容器存储。新 wrapper 不接受 RN 路径或秘密接口；输入必须由未来可信原生 AEAD 调用方提供，结构解析本身不能证明 payload 已加密或认证。

要求与代码对应见 `docs/protocol-freeze/vault-ciphertext-store-candidate.md`。创建前完整复制并核对容器/wallet ID；旧记录不覆盖；load 完整重解析且不伪造新耐久 ACK；异常输出清零。IO 未知结果停止整个 handle，重开仅观察，不授权重试扣款或证明新鲜性。FD 需属于调用 UID 的专用 0700 目录，生命周期由宿主同步。

新增 `tests/native/vault-store/store_test.c` 的 9 组、103 个父进程断言实际在实体 11785d69/API36 ARM64、shell UID2000 通过：完整创建/重开与 owned 返回、重复创建、ID/容器输入拒绝、内外层损坏、revision 非零拒绝、竞争创建、rename 后目录同步 EIO 的未知结果与停止、完整 ACK 后 SIGKILL/新进程重开、非法 FD/空参数。公开固定容器没有真实私钥或 AEAD 验证意义。强杀是进程故障，不是物理断电。

使用已安装 NDK27.1.12297006/CMake3.22.1，Android API24 目标，`-Wall -Wextra -Werror` 编译；来源、ELF hash 和原始结果见同目录 `source-association.json`、`configure.raw.txt`、`build.raw.txt`、`device-executable.raw.txt`。首次 push 后执行因文件 mode666 被拒绝，保留 `device.raw.txt`；只给本批公开测试 ELF 设置700后首次实际执行成功。旧 codec/journal 套件未重跑，原实现未修改。

新增 scoped Android workflow 编译双 ABI 并执行公开 x86_64 shell 消费者；远程 CI 尚未运行，不能把配置算通过。此次实际验证只涵盖 ARM64 shell。真实 App UID、可信 noBackup 目录/JNI 宿主、密文发布前的认证加密、固定秘密 payload/profile、恒定时间恢复 provider、受保护创建/导入/备份、回滚防护、硬链接、掉电与专业审查仍未完成；尚无资金签名或完整钱包闭环。

本对话自评核对了 copy/parse/ID、只创建、锁/原子发布复用、未知写停止与错误输出；独立工程和专业审查 not_run。候选版本和旧 artifact 明确修订见 `registration.json`，未完成里程碑，无软件版本提升、提交或完成 tag。
