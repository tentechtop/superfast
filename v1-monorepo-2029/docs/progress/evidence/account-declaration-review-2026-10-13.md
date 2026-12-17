# 账户完整声明核对与失效适配 · 2026-10-13

批次 `F8-ACCOUNT-DECLARATION-REVIEW-20261013`，M0.04，五个新 F8 draft 产物。根 AGENTS / AI_HANDOFF、status/check / NEXT / current 和旧账户证明的实际证据为起点；HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`，其他开发者 dirty 保留，Windows 交付继续取消。源码版本按报告的 LF SHA256 核对，候选规范版本不作为软件发行版本。

## 实际代码

[accountReview.ts](../../../packages/wallet-ui/src/accountReview.ts) 复用旧严格 unsigned codec 与旧 authorization 的 review/inspect/失效处理。两个 APP 的共享包导出同一 factory；产品页面和资金流程尚未调用此模块，没有把测试资料挂在钱包首页。

- 从先独立解码、后复制的完整 canonical raw 生成 17 项详情；原生币的金额和费用保留精确整数最小单位，关闭金额为未知 `null`，而不是 unused zero 或虚构可用余额。
- 核对网络、chainID、创世、规则、发送者、代际和 nonce 七个期望值；这些匹配输入不证明真实链状态或可信来源。
- 三个本地 carrier 分别绑定完整 raw 与 32 字节来源标识；它们不是生产签名输入、真实模拟或余额证明。
- 会话只有 review、inspect、invalidate、setForeground。新 review 尝试先清除旧对象，后台、过期、时钟异常和输入/回调重入拒绝复活。没有 confirm/consume、私钥、Sign、提交或资金许可。

## 实际验证与首次失败

[首次验证](account-declaration-review-2026-10-13/final-validation.json) 记录六个命令：格式化/格式检查、共享 TS、产品 TS、新原生 runner TS 均为 actual exit 0；RN Babel 的新消费者首次 actual exit 1，75 项检查中 74 通过。三个模块用已安装 RN 0.84.1 Babel preset 转换，输出及 source map 保存于独立 `.build/dr-runtime-*`，测试没有重跑旧 codec/crypto suite。

首次失败是新测试假定全局 TypedArray.prototype.length getter 被替换后仍可成功核对；旧 codec 在 owned snapshot 后读取 `.length`，因此严格拒绝并返回固定 REVIEW_INVALIDATED。这是整个 realm 的基础对象被改写，不是输入 own getter 绕过。保留旧 209 产物不变，将新探针拆成两种可核查的条件：iterator 篡改仍得到同源完整详情；全局 length getter 异常必须清除旧对象、不给新 handle/详情，恢复后才能新建。首次测试源码快照、原始 stdout/stderr 和失败报告保留。

[修订验证](account-declaration-review-2026-10-13/revised-validation.json) 的三个命令 actual exit 0，RN Babel 新消费者 **76/76，21 个主场景**（以实际 TAP 的 `1..21` 为准），无 fail/cancelled/skipped/todo。包含四份旧公开完整 raw、独立 Node BigInt 金额及完整 carrier 对照、七期望不匹配、复制隔离、陷阱期间 raw 变更、预算先拒、严格 host、失效与时钟/生命周期重入。代码未变，复用首次三项类型检查并对照其绑定；仅重跑受影响的新消费者。

## Android 分项

[准备记录](account-declaration-review-2026-10-13/preparation.json) 使用原来的准备脚本创建全新 ignored overlay，再仅修改该 overlay 的入口、AppId、标签和增量输入。原脚本及原诊断源码不变，original 和 derivative 元数据分别保留。新 AppId `com.superfastwallet.reviewdiagnostic`，没有 INTERNET、cleartext 或 backup，关闭 DevSupport，使用公开 Android 模板 debug key；没有替换产品钱包/管理端或旧 codec 诊断包。

已授权的同一任务 AVD `superfast-m0-preview` 原先没有运行；[启动记录](account-declaration-review-2026-10-13/emulator-start.json) 核对无冲突进程/串号及原 AVD 路径后重新打开窗口，保留 userdata。仅选 emulator-5554；物理手机没有被操作，不重建信任、不读调试密钥、不清除全局 logcat。

[首次构建检查](account-declaration-review-2026-10-13/native-build.json) 的六个命令 actual exit 0：autolink、Gradle offline assemble、APK/HBC 检查、aapt badging/permissions、apksigner。Gradle 实际 BUILD SUCCESSFUL，1m42s、67 tasks；初 helper 将 packager/compiler map 路径写成 generated，导致其收尾断言失败。原始报告和失败保留；[修订关联](account-declaration-review-2026-10-13/completed-native-build.json) 只读取实际 intermediates map，不重编译，五份完整 JS/TS source content 与当前 LF 精确相同、composed map 等于实际 packager/compiler 合成，六份产品配置保持原字节。

APK 17,386,361 bytes，SHA256 `3c8bfcd6dd45e1221b351d9ea488ecf0048b869a7254f55dd4757b311e228e89`；HBC98 1,162,704 bytes，SHA256 `b158c5605b7b3b092f731d52ae9b8d3a479bf597ebf848efc976bbc9c7a7c5d5`，包内 bytecode 精确等于生成文件，含 x86_64 Hermes/React Native 库，public debug 签名 v2 验证通过。

[实际设备运行](account-declaration-review-2026-10-13/native-run.json) 记录 15 个 ADB 命令、正确 AVD/boot/ABI/API、APK 安装、installed base.apk 拉回哈希一致、启动及 PID 4075 的选择性 logcat。14 个命令 actual 0；新独立包尚未安装的 pm path 查询 actual 1/空结果属于显式预期。Android 16 / API36 / x86_64，HermesInternal=true、Release/HBC98/OSS250829098.0.9。

[设备结果](account-declaration-review-2026-10-13/native-result.json) **14/14，275 assertions，四份完整 raw facts，0 errors**；root 已实际查看 [诊断画面](account-declaration-review-2026-10-13/diagnostic-screen.png)，通过数一致。生命周期和时钟场景是原生 runner 向核对模块注入的测试输入，尚未绑定产品 AppState/可信状态，也没有执行真实用户确认或转账。原生构建、包检查与实际 Hermes 执行各有证据，Android ARM/iOS 产品资金仍未验收。

## 适用边界与交接

独立 AI 工程审查与实际源码/报告关联记录在同目录的 source-review / engineering-review；专业审查未运行。M0.04 / F1–F8 仍未完整冻结，账户费用/nonce/代际/关闭原子执行、可信链状态与模拟、设备秘密边界和逐笔签名/提交仍未完成；此批不是完整链、钱包转账或里程碑发行验收。不产生完成 tag 或软件发行版本。

旧 209 产物的元数据、版本及源码 LF 哈希按 `.build/dr-old-manifest.json` 校验，不随本批改写。五个新候选另行登记；current / SESSION_LOG / module-map 与 handoff:sync/check 的实际收尾见 `final-closing.json`。下一批集中推进可信账户状态/模拟和账户原子执行及生产签名规则前置，复用本批已验证核对模块，不重复这版本的检查。
