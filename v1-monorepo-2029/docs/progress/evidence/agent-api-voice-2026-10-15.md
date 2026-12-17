# Agent 本地工作与 API 语音：代码和 Android 包交付

2026-10-15 开始，2026-10-16 续核。当前为可审代码与包，设备验收待完成。精确源码、命令、旧失败和未验范围见 [closure](agent-api-voice-2026-10-15/closure.json)、[恢复点](agent-api-voice-2026-10-15/handoff.json)及原始输出。

用户最新明确语音改 API，覆盖历史仅系统识别决定；同时要求本地记忆、工作处理与网络搜索。根和钱包 AGENTS 已追加覆盖关系，历史保留；[实际决定索引](agent-api-voice-2026-10-15/user-decisions.json)不含凭据。

- 复用原加密配置和 HTTP 代理，加入原生 AAC 录音→松开 multipart 上传→完整 UTF-8 转写→可编辑草稿。支持上滑/取消转写、离开/后台、代理切换、超时与固定错误；不再依赖系统识别服务，不自动发送。默认沿用已存官方 OpenAI 配置，转写模型单独设置；其他提供商可独立配置兼容音频服务，保存的语音密钥不返回 UI。
- Agent 接入真实 Responses/web_search 与本地记忆/工作函数；其他兼容提供商使用 Chat Completions 函数，联网未接入会明确拒绝，不自动替换模型。任务逐步持久化、绑定原提供商/模型、暂停后可继续；完整文本及来源链接可查看。保存记忆须完整查看后明确确认，支持查看删除和 App 内工作成果/待办；不读取任意系统文件，不具备资金或外部发送工具。
- 复用 AiConfigVault 原实现，原聊天配置格式不变，新增独立 voice/agent 的 key、AAD、noBackup 文件与原生 revision CAS。API/钱包秘密检测先于模型和持久化，新增嵌套 JSON 参数解码与公开 BIP39 词序列拒绝；分类器不是恢复/派生或完整秘密识别保证。删除当前工作清空对应对话，避免后续发送重新保存。取消不回滚已发往原生存储的本地写，保存确认丢失时以重读结果为准。

适用验证：Agent 初版10项通过后，因新增秘密检测运行受影响12项；hold controller9项、JDK multipart14检查/4,900,024公开音频字节通过。最终类型/静态/模块边界、ARM64 offline 编译构建和 APK 签名/当前 JS及资源新鲜度通过，未重复旧 AI115、reader、AEAD、密文容器或恢复 payload 套件。CI新增对应入口并补 shared 编译顺序，远程未运行。

初版包 f43a36a4 的原验证保留；后续秘密/删除/设置修复经必要增量构建，最终包 **5db25b4f1163639ab873acd8f1ce7eadd1985914ccdb3fe963c0688503058ac0**，路径 `.build/agent-api-voice-2026-10-15/wallet-agent-api-voice.apk`。旧 preview task 不存在、debug offline缺AAR的失败保留，使用已有 release fallback 成功，未安装工具链。

实体11785d69先 offline，reconnect 后重新出现但为 unauthorized；已向用户请求在手机允许 USB 调试，未代答、绕过或反复催促。本批未尝试安装，最后已知仍是590f8195/UID10209。实际麦克风/API转写、所选模型真实搜索/函数工具、App UID加密存储/CAS/重启、最终键盘/底栏及iOS均 **not_run**；公开测试或APK不替代这些验收。未读取/记录/输入key，未改原配置、数据、锁或代理。

作者完成有限自查，独立工程/专业审查未运行。协议 candidate0.58.0/475项均保持 draft：5旧条目显式修订，23新登记，447旧条目不变；旧LF preimage经原摘要验证保留，不冒称原raw。软件仍0.0.1，无完成里程碑、Git提交/tag或推送。完整F1–F8、安全、恒定时间原生恢复、受保护创建/导入与真实资金闭环继续未完成。

节点另外已按精确归档续审 INIT28份及 REPLAY-WRITE-INTENT35份：后者15真实命令/22主99含子测试、6真实切点/3ACK/8拒绝/7SIGKILL的生产者原始证据核对，未重跑；根 Linux gate改选新保守未决语义消费者。见 [限定审阅](node-recovery-review-2026-10-15/init-and-replay-review.json)。新 enabled-anchor 工作保持节点所有权且未批准；实际root CI/race/远程为not_run，不用旧通过覆盖新WIP。

接续：手机授权恢复后只通过正常App沿用已有配置验证；等待时继续复用 payload/libsecp/MbedTLS/AEAD/vault_store 的原生恢复最小内核。Windows取消、资金逐笔授权及冻结依赖保持。
