# 钱包共用账户声明编码实际证据

F8-WALLET-ACCOUNT-CODEC-20261012 / M0.04，2026-10-12。新增 [accountIntent.ts](../../../packages/wallet-ui/src/accountIntent.ts)，从共享 package 入口导出，供独立钱包和管理端使用同一份原生转账/关闭未签 codec。没有接资金 UI、私钥、签名、模拟或提交，不能把本分项当可转账钱包。

## 已实现源码

完整 16 个字段与旧 Go SFTXPRE1 的 317/285 字节对应：三网络标识、规则、发送者、代际/nonce、有效高度、总费用/资源/单位费率预算、接收者及转账金额。关闭没有 raw 金额字段，host 必须明确提供零 amountLE。

5 项 u64 仅 canonical ASCII 十进制字符串，LE256 保留全部 32 字节；以有界小整数做端序转换和精确金额格式化，不通过 Number 承载完整 nonce/金额，不依赖 BigInt、Buffer、React 或新增库。金额 formatter 只返回原生最小单位整数，不选择币制/余额或实际费用。

host record 使用精确 own enumerable data descriptors，拒继承/额外/symbol/accessor，getter 不执行。字节使用 intrinsic slots/copy，只允许普通当前 realm Uint8Array/fixed ArrayBuffer；拒 Buffer、subclass、cross realm、Proxy、SAB、resizable、detached 和 own shadow 属性。输入预算先于索引枚举和完整快照；成功输出不保留别名。细则与固定错误优先级见 [候选契约](../../protocol-freeze/wallet-account-codec-candidate.md)。

## 独立资料与静态修订

新 Python 仅读书面契约，构造 160 个 JSON host 案例：107 encode / 30 decode / 23 amount，29 成功、131 拒绝，3 个固定整数锚。JSON `{bytesHex}` 明确由实际 Node 测试适配为 Uint8Array；Python 不假装模拟 getter、Proxy、realm、SAB 或 native typed-array slots。

一次生成实际退出 0，源、160 个资料和原 stdout/stderr 完整保存。静态审查要求完整 metadata、计数、锚和 ID 检查，参考源从 `6faab873…` 修订为 `84e796ad…`；初始和修订源都另存不可覆盖快照，160 个资料对象不变，没有再次生成。root 同步钉住新旧 fixture 契约及数量/字段/ID，并修正 hex-wrapper `$` 尾换行边界；生产作者在预审前把 u64 regex 改为有限 ASCII 字符检查。这些均在正式运行前完成，不是功能测试失败。

旧 4 份完整声明和 87 个独立字节案例用于验证**新 TS 实现**，旧 Go、旧 Python 功能没有重跑。旧 Go 的 Linux ELF/107 PASS 证据保持原版本；旧 192 个产物不改。

## 首次正式运行

[正式记录](wallet-account-codec-2026-10-12/final-runtime.json) 中 12 条命令全部退出 0：限定新文件/config 格式化与检查、新 Python 重放、TypeScript 5.9.3 版本、targeted lint、全入口 typecheck、shared emit、RN Babel 转换、单个新 Node suite、Hermes 版本/编译/bytecode dump。

实际测试运行 **React Native Babel emitted JS**，7 顶层、302 tests 全部通过，无 fail/cancelled/skipped/todo。包含旧完整 bytes/87 个分支、新 160 个 host 事实、实际 JS getter/Proxy/不同 realm/Buffer/subclass/SAB/resizable/detached/extra、BigInt/非有限数拒绝、null-prototype、subarray/复制，以及两种操作共 1204 个 proper-prefix 检查。PASS 数不冒充独立事实数量。

本机现有 @babel/core 7.29.7 / @react-native/babel-preset 0.84.1 同次转换实际加载 494 个文件；测试 child 实际加载 18 个文件。Python 3.12.14 重放同次记录 61 个 runtime 文件和 executable，包括实际启动 provider。全部文件 raw 摘要记录，不宣称全是标准库。

Hermes 编译器产物 HBC 98，11938 字节，SHA256 `98b4928227a5c0b1bdfeb1c9ac21582d6c13639ab5ef9fa8bf0e620636aa56de`，实际 compile 与 dump 退出 0。编译器来自已有 RN 依赖、在 Windows host 上生成移动 JS bytecode，不恢复 Windows 产品构建/打包。它**不是 Hermes runtime 或 Android/iOS 设备执行**；新模块未重新构建进 APK，也未安装到手机。

15 项源码/config 稳定绑定，24 份正式 stdout/stderr 原始 Buffer、tsc JS、Babel JS 全快照、Node/Babel loaded files、HBC/compiler 文件与 Python 初始/修订/最终来源关联，见 [收尾记录](wallet-account-codec-2026-10-12/final-closing.json)。不重跑旧模型、行情、手机或 npm security audit，不引入新依赖。

## 审查与接续

[跨作者静态审查](wallet-account-codec-2026-10-12/cross-review.md) 由源码作者只审其他作者测试/资料/doc/config；[独立工程审查](wallet-account-codec-2026-10-12/engineering-review.md) 核 production、tests、实际编译/Node/Hermes/Python/来源与旧版本关联，未重复功能测试，未解决发现为空。两者不是具名专业或资金批准。

新增 5 个 F8 draft 产物，candidate 0.24.0 / 197；旧 192 metadata/version/LF 与依赖保留。完整冻结 ready=false、41 pending，M0.04 in_progress / not_release_ready；没有里程碑完成 commit/tag。现有 APK 的旧安装/交互证据只覆盖其原源码，不自动验收新共享模块。

下一步集中实际签名/envelope/地址控制、可信状态与模拟/完整显示绑定、逐笔设备授权及账户费用/nonce/关闭执行，再接钱包提交/最终结果。完整协议、报价历史/覆盖时效、共识恢复、专业与 Android/iOS 安全签名仍未完成；Windows 交付取消继续适用。
