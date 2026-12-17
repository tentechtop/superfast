# Android Hermes 编码器独立工程审查

2026-10-12T11:58:10.037Z，审查者 `/root/native_codec_reviewer`，结论 **passed**，未解决发现为空。审查最终 10 个代码/config 源绑定、原始日志、APK/HBC/安装副本、实际映射关系、失败阶段与主证据语义；未重跑构建、ADB 或功能测试，未修改生产源码。

独立包 `com.superfastwallet.codecdiagnostic` 在 task-owned `superfast-m0-preview`、serial `emulator-5554` 上实际运行。Android 16/API36/x86_64，PID 3637，Hermes Release/bytecode98/OSS250829098.0.9。实际 **327/327 案例、24190 次断言、251 固定事实、1204 前缀、0 错误**；38 个 host 探针通过，5 项 Buffer/SAB/resizable/detached/cross-realm 明确 not_supported，不计通过。TypedArray.set 原型覆盖及完整拓扑恢复探针、getter 不执行、整数与复制边界均有实际结果。

D 构建 7 命令退出 0。设备 15 命令中 14 次退出 0；安装前独立包不存在的 pm path 预期退出 1。PID 日志完整 JSON 与独立结果文件、运行报告相同；本地截图已查看，诊断用途与计数一致。安装副本与构建 APK SHA256 完全一致 `64cc2204019529e191c7977acb18cd39cc47b5ba347c3563fb82a8e662ca1416`，17,420,249 bytes。HBC 1,196,608 bytes/98，生成与 APK 内容完全相同；公有 Android Debug 签名、仅 x86_64、无 INTERNET、不备份/cleartext。

packager map 503 sources 中 runner/index/共享 codec/两份 JSON 的完整内容绑定 5 源；compiler map 1 source；composed map 499 sources 绑定 3 个 JS/TS 源，实际组合函数输出完全相等。JSON 的 composed mapping 真实缺省，不伪补；完整事实由 packager 内容绑定。31 overlay 文件与 6 产品配置原件、审计 Node 198 require-cache 文件及 archive Python 63 runtime 文件是来源记录，不冒充 Android 动态模块覆盖。

已关闭的发现：补显式 host JSON 构建输入；补已有原生 Buffer 的实际支持标记；修继承 TypedArray.set 支持判断与 finally 恢复；修 overlay 包解析与三个根目录对齐。A/B/C 构建失败、两次审计断言失败、语法/保护拒绝、unauthorized 与 pm-path 预期修订均保留；后续成功不覆盖历史，不把这些阶段称为 codec 运行失败。旧 197 条与旧共享 codec/资料维持原版本，完整 metadata/LF 护栏交由收尾核对，无旧功能重放。

本结论限于隔离 Android unsigned codec 诊断。完整协议仍 41 pending/ready=false，M0 未完成；安全存储、资金签名/授权、可信模拟、账户账本与费用/nonce/关闭、提交及 Agent、其他 Android/iOS、产品集成均未获本审查通过。AI 工程审查不是具名专业批准，Windows 交付保持取消。具体绑定与范围见 [JSON](engineering-review.json)。
