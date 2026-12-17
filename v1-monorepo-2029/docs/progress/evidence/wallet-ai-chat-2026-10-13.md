# 钱包与管理端 AI 产品联调

批次 `WALLET-AI-CHAT-20261013`，归属 M0.03；M0 和完整钱包仍未完成。用户指出没有可用功能，本批把已指定 AI 服务接入实际产品，不再只显示诊断页。用户随后再次指出钱包核心未完成，下一主线恢复到创建/导入、设备签名及节点交易接口。

## 实际新增

两端复用 `AiChatPanel`、严格文本客户端和 Android `SuperfastAiAccess` library。页面内展开设置，可编辑服务、安全输入凭据、读取真实模型、选择模型/思考、保存/删除设置及发送/取消/清空文本对话。资产未知仍为“—”。不包含创建/导入、账户余额、钱包签名、转账、交易工具或长期记忆。

配置采用 AndroidKeyStore AES-256/GCM 与 noBackupFilesDir AtomicFile，HTTP 使用系统 TLS、固定 API 路径、禁止重定向、响应字节上限及取消。后台/隐藏工作区使旧请求与消息失效；原生 host pause 另外取消活跃 HTTP。密钥只作为请求认证凭据，未写入源码、测试、证据、请求正文或认证日志。本批未导出凭据。

## 真实服务和产品

`CLIProxyAPI` 既有 executable 的 8317 启动失败，Windows 保留区间为 8312–8411；8517 也处于保留区间。仅修改外部原配置的 port 为 18317；随后根据实际监听的 verge-mihomo 7897 配置现有本地 proxy-url。未安装/编译工具，未修改 Superfast Windows 交付。现有服务最后启动 PID59364。

主机地址为 `http://127.0.0.1:18317`；模拟器 `tcp:8317 → tcp:18317`，APP 使用用户指定的 `http://127.0.0.1:8317`。无凭据 models=401，有凭据 models=200/10 个实际模型。未配置上游代理时两个文本请求实际 500；修复后 `gpt-6-luna` / low 返回 200、stop、完整文本，约 3345ms。实际支持结论限于这一组合。

| 产品           | 当前不可覆盖 APK SHA256                                          | 模拟器实际操作                                                                                                                                          |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 钱包 wallet-d  | e3273089aa38c29e0209971a92288dab5d83a2c5b26fbe9b425af537dbcdb988 | 安装字节一致，PID4392；设置、10 实际模型/2 非文本禁用、gpt-6-luna/low、保存及真实中文回复。强停后 PID5050 恢复设置，旧对话清空                          |
| 管理端 admin-b | 079183110c1e27fd9783e176b05ee4d68ac99de6e0b01b413f707bf13ba17576 | 安装字节一致，PID5206；我的钱包、设置、10 模型、相同选择/保存/真实回复。节点工作区隐藏 AI，返回恢复配置而不复活对话；实际取消待回复请求后 5s 无助手消息 |

两包均 0.0.1-preview、x86_64、HBC98、公用模板预览签名；Gradle 和包含新共享源码的嵌入 bundle 新鲜度检查实际通过。历史 `.build/releases` 未覆盖；本批产物在 `.build/ai-product-20261013/wallet-d` 和 `admin-b`。

## 验证与修复

- 独立新客户端测试最终 109/109；此前两个 reviewer VM require 失误及真实 RN URL IPv6 反例保留，修为不依赖 RN URL 的严格地址解析。UTF8 请求/响应边界、固定错误、新模型/正文秘密反射等新边界由当前测试覆盖。
- 两次正式 TypeScript product/shared、限定 lint/format 各 4 个独立命令为 0。第二次对应新的 inline UI，20 个源码绑定稳定。没有重跑未改动的旧账户/Go/共识套件。
- wallet-a 离线依赖缓存不足；wallet-b 在线解析成功后实际 Kotlin 不支持公开 SDK 的 O_DIRECTORY。修为 O_RDONLY + fstat/S_ISDIR + fsync；wallet-c 构建成功后实际设置触摸立即关闭。原因是 own Modal 与 blur 失效逻辑的源码推断，未声称有事件日志证明。
- inline 设置修复后 wallet-d、admin-b 各两个构建/包校验命令为 0，安装包拉回哈希一致；实际设置能够打开并完成联调。触摸失败手录次数原3实际2，独立更正保留原文件。
- 原始源码审查、修订审查及作者记录均保留；最终静态审查 29 个当前绑定，未发现源码阻断，专业批准为 false。实际运行材料另行复核，不把静态审查算作原生验证。

## 实际覆盖的限制

已有合同中的公开资料 native storage/HTTP 极限测试尚未全运行。所选模拟器不提供 adbd root，密文私有文件检查实际不可执行，已保存记录；实际保存/冷启动读回是独立证据，不能据此宣称硬件安全。删除设置原生运行、手动通知栏 blur、本批原生 redirect/TLS/timeout/大小极限、host-pause socket abort 仪器观测、其他模型/思考组合、ARM 和 iOS 均未验收。iOS 没有此原生适配，会明确拒绝。preview XML 不支持据纯 parser 推定 IPv6 HTTP 已实际可用。

AI 是真实文本功能；无账户、资金签名或链上执行。完整冻结仍 0.33.0/247draft/41pending/readyfalse，软件版本不等于候选版本。M0 未达到适用验收，不创建完成标签或发行版本；里程碑版本管理要求保持。

## 可核对材料

材料位于本同名目录：`formal-validation.json`、`ui-revision-validation.json`、`client-targeted-fourth.json`、`client-reviewer-test-history-supplement.json`、两份 `source-review*.json`、`wallet-a/b/c/d-build.json`、`admin-a/b-build.json`、最终两份 `*-install.json`、`api-start-and-first-probes.json`、`api-corrected-probe.json`、`product-runtime-packet.json`、实际 XML/PNG、取消结果和私有文件不可访问记录。构建/检查/安装有各命令实际 exit/raw；认证调用和界面操作只记录无凭据输出，认证正文未归档。

实施合同与官方 API/系统依据见 [AI 设置与文本对话](../../ai-chat-implementation.md)。工程审查不是专业批准，不改变链、资金或逐笔授权门槛。
