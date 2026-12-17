# F8 既有 Android 产品 UID 的日志端口运行核对

版本 `0.2.0`，状态 `draft`，M0.04。承接 Android journal host 和 RN delivery
bridge 候选。本批仅核对真实 RN/Hermes → 既有严格 shared adapter → 不变的
Java/JNI/C 日志端口，不实现资金签名、链或金融原生再验。

2026-10-14 当前 RN 接口按 [数字字节传输候选](android-rn-journal-bytes-candidate.md)
升级 protocol2，使用 `loadBytes`/`compareAndSwapBytes`，ID及payload为数字数组；
旧 String 方法不再导出、不回退。原0.1消费者真实NUL截断失败保留为旧版本
证据；修改源码或构建通过不自动把原失败提升为v2实际通过。

## 同产品测试变体

新源码只在 `tests/native/task-journal-rn/`：临时 Gradle `-I` 入口设置已有
preview 的 test entry/debuggable，不改持久产品 DSL、Manifest、依赖、签名、
包名、版本、旧模块或任何现有协议来源。正常无 `-I` 构建不包含此测试入口。
仅该临时主 app 启用 preview variant，避免 AGP 共用 CMake 任务混入其他
app variant 的 AAR 模式；native CMake 固定 Release 匹配原 RN release AAR，
Android debuggable 位只供 run-as，不能把它当生产安全验收。
它保留并注册实际产品原 `index.js`/App 组件；不新增独立诊断 APP、诊断界面、
演示余额或交易成功页面，不将临时 test bundle 叫作默认正常入口验收。

仅显式启动原 MainActivity 并提供严格
`superfast-journal-public://run/<nonzero32lowerhex>?phase=create|reopen|inputs`
时运行。普通打开、非法 URI、未知 phase 不执行。只使用新公开 runID 的固定
派生 journal namespace，与 API 配置、用户记录、密钥及真实交易分离；没有
路径/FD/任意文件名输入。现有正常组件的读取行为不授权测试写用户数据。
`inputs` 仅定位实际失败的原生输入拒绝组与模块/Hermes，不重跑已过9组，
不读写主/坏记录；保留固定错误期待及未知写停止，不 reset 或重试。

debuggable 仅供已授权 ADB 读取本批公开测试记录与 UID 元数据，不作为生产
安全环境验收。设备认证规则保持，禁止访问或设置 PIN、助记词、私钥、API
密钥及用户聊天。应用更新使用同包/同公开预览签名 `install -r`，不 uninstall、
clear data、改变 keystore 或恢复/迁移其他 AVD。根唯一操作模拟器与 APK。
实体手机及 sol 旧网络/AVD不操作。任务后恢复两端先前已校验的正常 APK，
打开正常钱包前台；正常源和用户配置不改。
根只核加密 API 配置文件的散列元数据，不读取其内容；观察时点限临时
APK 安装后、第一次启动前与测试后、正常恢复前。不能据此宣称更新前或
正常恢复后的全部用户数据验证。

## 实际核对与结果

消费者必须使用真实 Hermes/NativeModules，不能 stub/native fake。完整公开
`wide-transfer` envelope/候选ID直接引用原固定事实，不产生新签名，不将结构
合法当签名或资金权限。共用 journal 固定身份、规范完整金融 JSON 与本地/payload
修订，load 永远不是新 ACK。create、update、跨实例读取、同修订竞争和严格
拒绝独立坏记录，都核对完整字段/字节和实际固定错误。

竞态只允许一个成功 CAS；失败可为 shared 预读 CONFLICT，或进入真实 nativeCAS
后已知 CONFLICT 被 shared 转为 WRITE_UNKNOWN 并停止该 JS journal。已知
CONFLICT/BUSY 不属于 Java `uncertain()`，native module仍可用时允许 fresh JS
查询实际文件；这不是未知 IO/global STOPPED 恢复。真正 IO/输出传递未知/停止
不得重试、reset 或自动继续。root 根据实际错误保存结论，不预填失败类别。

主记录的严格 CAS 返回 void；实际 fulfillment 经不变适配器核对完整 native ACK，
报告保存随后独立完整 load 包（durable=false）。坏记录和报告 namespace 的
直接 native ACK 分别保存，不冒充主记录原 ACK。只有保存实际公开完整报告、
核对主记录原字节及唯一目标 PID/包/UID后，才
对该应用 PID 发 SIGKILL。随后确认无旧进程，以同 runID 的 reopen 启动新
module/runtime，核对相同完整 r2 字节、修订与 durable=false，不只比较一个
bool。保存强杀前后实际文件原字节与读取 UID/owner/mode/nlink；报告原字节
及来源/Hermes bundle/package/安装/PID关联分别留存。

报告按实际 event 生成通过/失败，错误不带异常 stack、路径、秘密或用户 URI。
原生包不可用或未知写时记录 failed，不静默跳过或假 ACK。固定公开日志前缀
仅作有限故障取证，根只保存该前缀，不保存其他应用日志。消费者的报告也用
真实原生 opaque CAS 写入；报告 ACK 不代替被测完整记录的独立 ACK/文件核对。

## 留项与原证据

旧 Node45、独立 Java/JNI16、67 delivery、126 C、密码学/codec/给定状态同版
套件不重跑。新的实际平台组合有自己的源码/安装/结果和独立工程审查，不能
把旧结果搬到产品 UID。暂时调试标志和测试 bundle 与正常发布环境区分，正常
产品恢复与用户数据保留单独验证，不从测试通过推定。

Native金融 JSON/身份修订独立再验、全部 worker/fault 注入与真实未知写恢复、
三个 hardlink guards、IO崩溃切点/掉电/备份恢复/反回滚/fencing、秘密创建导入/
逐笔签名、可信账户/模拟/链提交/最终回执/业务 Agent、其他平台及具名专业
批准仍未完成。F1–F8/阶段依赖、安全门槛保持；软件 `0.0.1`，未完成里程碑
不打完成标签，Windows交付取消和用户安全锁暂缓保持。
