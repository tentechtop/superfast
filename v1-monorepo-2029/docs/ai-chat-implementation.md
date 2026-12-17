# 钱包 AI 设置与真实文本对话

2026-10-13，本批响应用户“啥功能都没有”，实施可在产品使用的 AI 服务设置与文本对话，复用到独立钱包及管理端的钱包工作区。不宣称链上账户、签名、工具执行、长期记忆或完整冻结完成，原节点/账户计划不取消。

## 功能边界

- 地址、API 密钥、模型、思考程度可由用户配置；从该服务 GET /v1/models 获取实际列表，不填截图模型或虚构回复。用户选择模型；思考默认不发送参数，其他选项按明确选值发送 reasoning_effort，拒绝时不重试降级。
- 采用明确的 Chat Completions 文本适配，POST /v1/chat/completions，stream=false、store=false；没有 tools/functions 或资金接口。有效回复只作为 AI 文本，不转成转账成功或可信链事实。
- Endpoint 可为 HTTPS，或开发精确回环 HTTP（127.0.0.1/localhost/[::1]）；拒绝 userinfo/query/fragment/任意外部明文。输入可包含 /v1，规范化为根；保持预览清晰的回环明文策略，不拓宽为任意LAN例外。
- 超时、主动取消、后台、工作区隐藏、设置改变/删除、清空对话或组件卸载取消旧请求。操作序号/配置版本检查使迟到响应不能恢复旧模型/对话；设置改变重置模型与旧会话，不静默保留其他来源数据。
- 只接受一条完整assistant文本（finish_reason=stop）；拒绝工具调用、不完整/过大/错误结构、空文本或secret回显。错误固定分类与HTTP状态，不显示provider错误body或异常文本，不记录key、Authorization、用户聊天内容。

## 共享接口与原生边界

`packages/wallet-ui/src/aiClient.ts` 纯TS：

AiConfig = {endpoint:string, apiKey:string, model:string, effort: 'default'|'none'|'minimal'|'low'|'medium'|'high'|'xhigh'|'max'}。

ChatMessage = {role:'user'|'assistant', content:string}；界面只展示实际发送的user和实际取得的assistant回复。当前会话保留内存，长期聊天/记忆持久化仍未完成。普通设置不构成交易授权。

`normalizeAiEndpoint(string):string`、`listAiModels(config,transport,id):Promise<string[]>`、`sendAiChat(config,messages,transport,id):Promise<{text:string,responseModel:string}>`。transport.request({id:number,url:string,method:'GET'|'POST',apiKey:string,body:string}):Promise<{status:number,body:string}>、transport.cancel(id:number):void。导出 AiClientError 和固定code；消息预算32项/每条8000字符/总64000，回复JSON最多1MiB，回复文本最多32000字符，model列表最多128项/ID最多200字符。不把完整秘密拼接进消息；检测配置key或典型私钥/助记词字段作为输入时在本机拒绝发送。

`packages/wallet-ui/src/aiNative.ts`：NativeModules.SuperfastAiAccess 固定适配，methods readConfig():Promise<string|null>、writeConfig(json:string):Promise<void>、clearConfig():Promise<void>、request/cancel。config JSON只含上述4项，不能当钱包私钥库。无平台实现时明确不可用，不退到AsyncStorage/文件明文。

Android共享 `native/ai-access/android` library，两APP手工注册同一ReactPackage。AES-256/GCM随机IV，AndroidKeyStore不可导出key；只在noBackupFilesDir用AtomicFile存加密配置，AAD固定版本与包名。read缺配置返回null，损坏/解密失败固定拒绝且不自动生成假成功。write返回前真实finishWrite，失败不能报告保存成功。无真实key测试/源码，测试使用明显非秘密字符串。emulator只证明系统Keystore使用，不宣称硬件安全。

原生HTTP使用URLConnection禁止所有redirect，限制GET/POST与URL策略，TLS系统验证不修改。连接/读取超时、总请求时限和响应字节上限；取消disconnect，不返回provider错误body。密钥仅Authorization Bearer，不能进入URL、请求body、日志或异常。每次request独立ID，不同页面共享native module不得ID碰撞；JS adapter分配进程内唯一ID或UI使用独立全局递增值。

`AiChatPanel.tsx` 共用主题/Button，secureTextEntry密钥输入、可编辑服务地址、读取/保存/删除设置、实际模型列表选择、思考选择、消息输入/发送/取消/清空、真实状态及错误。资产仍首页顶部；无演示账户/余额。active=false与AppState后台均失效旧请求；隐藏admin workspace不会继续请求。Android先实际构建/验证，iOS无native适配不得标已支持。

## 验证

新client边界/真实本机HTTP测试使用非秘密fixture，无fixture接入产品页面。系统存储实际原生公开测试资料读写/重启/删除/密文检查及真实HTTP取消/重定向/上限；产品APK源/包/安装/PID/可见设置与模型/对话关联。用户已提供开发服务；当下HTTP ECONNREFUSED已实录，服务启动后只在内存使用用户凭据做实际请求，不写任何源码/证据/原始认证日志。

API来源：[Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)、[Reasoning](https://developers.openai.com/api/docs/guides/reasoning)；服务是否支持具体model/effort须以实际请求为准。Android来源：[Keystore](https://developer.android.com/privacy-and-security/keystore)。沿用Studio/awesome-design-md Revolut信息层级，不改变配色和资金确认规则。专业批准、所有平台、钱包秘密/签名、Agent工具及完整发行范围仍未完成。
