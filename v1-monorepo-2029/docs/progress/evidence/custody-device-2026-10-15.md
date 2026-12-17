# 真机安全能力与原生 AEAD 前置 · 2026-10-15

批次 `F8-CUSTODY-DEVICE-20261015`，M0.04/F8。接手运行
`handoff:status/check`，650 源文件无漂移，HEAD 仍为
`b700eac9ef5d79be8cd49340fe6ef2711cebe108`；保留整仓其他 dirty。
本批按 ADR0006、原生保管契约与协作文件所有权接续，不越过完整冻结及 M1→M2→M3。

## 实现与要求对应

| 要求 | 实现与验证 | 实际覆盖 |
| --- | --- | --- |
| 核对当前真机安全能力 | ADB 明确选择 `11785d69`；native Keyguard 实际调用，当前用户0/API36 | `isDeviceSecure=false`，shell UID2000；不是旧模拟器结果或 App UID 结果 |
| 不降低认证 | 复用 `AndroidVaultKeys`，无安全锁时 create/open 实际返回 `DEVICE_LOCK_REQUIRED` | 未生成钥匙，未改变 PIN、录入或系统设置；不推定 alias 存在状态 |
| 一次操作绑定完整内容 | 新 `VaultAeadOperation` 绑定自有 input/AAD、provider nonce、完整 ciphertext 长度；新 `AndroidVaultAead` 消费原准备并核对认证结果的同一 Cipher | 内部包，无 JS/Agent/HTTP/资金入口；完整结构仍由原容器 codec 校验 |
| 必须真实密码操作成功 | 对固定 AAD 执行真实 `updateAAD/doFinal`，固定错误与长度检查 | JDK/Android 软件 AES256-GCM，不是 Keystore 认证正路径 |
| 取消、过期、异常不恢复 | 单次消费，native 单调时钟前后检查及回退拒绝，取消和失败清理自有缓冲 | 显式 primitive；未来原生页面仍须绑定生命周期 epoch、取消和过期清理定时器 |
| 自动回归与来源 | Node/OpenSSL 三份完整独立输出、新 Java 消费者、实际 Android DEX 摘要一致；根 check/独立 Android CI 已接入 | 本机适用分项通过，远程 CI 未运行 |

新集中契约见 [android-vault-aead-candidate](../../protocol-freeze/android-vault-aead-candidate.md)。
没有重写恢复算法、secp provider、账户 codec/store 或 Pebble，也没有增加余额/交易演示值。

## 实际验证

`run1.json`：JDK21 `javac -Xlint:all -Werror --release17`、Android36 adapter
编译/D8、DEX 设备摘要匹配和真实 shell 执行均成功。JDK 与真机各14组、7663断言，
其中逐字节变更165字节 AAD、48字节 ciphertext/tag，以及自有副本/清理、替换Cipher、
重复完成、取消、预算、前后截止/时钟倒退/异常及两个竞争完成线程。
三个大小1/32/4096的完整期望输出由 Node/OpenSSL 单独生成，见 `reference.json`。
断言数包含逐字节核对，不将它当独立业务案例数量。

`refusal.json` 新增了真机 create/open 拒绝检查；当时 runner 仍默认执行完整14组，
因此这次重复组不是新增覆盖，也不累计两次数量。已修正 runner，提供
`--mode capability` 定向接续。最终 `capability-only.json` 实际只核当前能力/拒绝，
没有再执行 JDK/Android 已过 AEAD 组；报告明确 `not_run_capability_only`。
该定向续核再次编译当前 adapter/consumer，完整 Java 运行源码与原已过来源相同，
当前 Node runner/generator 的后续差异是定向模式与格式，另核语法及生成字节。

## 保留的失败与边界

第一次为读取钱包真实 UID 编译签名的 test-only instrumentation 安装，设备返回
`INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`。ADB 默认 incremental
安装器随后自动尝试 streamed，仍被同样拒绝；这是同一个命令的内部行为，命令输出转录保存
在 `installation-failure.json`。本批没有再次安装该 APK，没有绕过限制或更改设置。
真实 App UID、实际 KeyInfo、每操作认证与 AEAD 正路径仍为 `not_run`。

准备 activeWorkPackage 时曾使用不存在的 `selection.resume` 属性，PowerShell 报错；
随后按实际 schema 的 `resume.step` 修正。一次读取证据的 shell 引号错误也没有执行
目标读取。两项未改变设备或协议。首次单独编译 shell bootstrap 对 deprecated
Looper 的处理后来收窄为测试 main 方法的局部注解；最终严格编译没有全局禁用 lint。

本批没有钱包恢复秘密、创建/导入/备份原生页面、生产秘密 provider、密文发布/恢复、
本笔签入、可信账户/模拟、节点提交或最终回执。AEAD tag 不证明新鲜性或资金许可，
取消与完成的并发结果须由未来页面 epoch 再约束。API24–29、iOS、跨UID/失效/重装、
掉电、防回滚与专业审查均未完成。原 UI、API 配置和数据保留，没有重打产品预览包。

源码自评检查消费顺序、缓冲所有权、固定错误、长度/nonce/时间与权限边界，
独立工程审查和具名专业审查 **not_run**。旧依赖安全、完整冻结和运行链阻断继续保留。

## 恢复点

下一批集中原生恢复秘密 provider 的恒定时间公钥派生适配、固定内部 payload/profile、
受保护创建/导入及密文耐久发布，复用旧恢复向量与 libsecp provider，不使用旧 Go
公开测试的 NonConst 路径处理真实秘密。完整冻结、可信账户/模拟及链提交回执按阶段接续。
原生 prompt/认证正路径需设备具备安全锁且可安装获授权测试后，由用户亲自完成系统认证；
不代设或索取 PIN，也不反复催设置。

仅本批公开 DEX/fixture 目录留在手机 `/data/local/tmp`，无后台测试进程、key 或节点。
已恢复正常钱包 Activity；未清数据、未操作模拟器/admin、未恢复 Windows 交付。
M0.04 仍 in_progress，软件0.0.1，未完成里程碑，无提交/标签/推送。
