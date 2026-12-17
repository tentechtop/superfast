# F8 Android RN 日志桥的完整数字字节表示

版本 `0.1.0`，`draft`，M0.04。承接实际钱包 UID 的 NUL 截断失败，见
`docs/progress/evidence/android-rn-journal-runtime-2026-10-14/engineering-review.json`。
此为本机 RN 传输工程修复，不改变链协议、金融记录、签名/认证/逐笔资金权利。

## 必要边界

原 RN interop 使用 `NewStringUTF(utf8.c_str())` 传 String；实际 `A\0B` 成为
`A` 并持久 ACK。消费者正确检测完整 ACK 不匹配并停用，但不能把它当原生
输入已拒绝。只在 JS 校验，或给 String 包一层 hex/base64/长度框架，不能独立
解决原生完整输入：完整合法 frame 后附 raw NUL/后缀仍可能被截成合法前缀。
不修改上游 RN/依赖，不保留该 raw String 方法作为兼容或资金路径。

模块名/五字段返回保持，传输常量升级 `protocolVersion=2`。唯一异步接口：

- `loadBytes(idBytes, Promise)`：exact16个数字字节，0..255整数、有限、非负零，
  且至少一个非零；原生生成拥有的 lowercase32hex ID。
- `compareAndSwapBytes(idBytes, expectedRevision, asciiPayloadBytes, Promise)`：
  修订 null 或原 safe integer 规则；载荷1..140000个数字，每个是20..7e的有限
  整数、非负零。NUL、非 ASCII、字符串元素、null、分数/NaN/Infinity及预算
  违规在入队/IO前拒绝；原生复制成拥有的 ASCII String 后才交旧宿主。

ReadableArray 先核长度和元素类型再读 Number，不能调用元素 getString；从
数字数组到 Java 拥有的 String 后所有字符已是 printable ASCII，旧 JNI/C
输入和输出 String 不含 NUL。接口不接受路径/FD、秘密、任意网络或执行器。
旧 `load`/`compareAndSwap` 不导出，JS v1 不回退；版本/方法缺失固定 unavailable。
桥在进入 Java 前的类型/资源异常仍可能失败，不意味着资金成功或确定未写。

## 实施与验证

JS factory 仍捕获 module/method/this，生成拥有并冻结的数字数组，不把外部
端口注入或代理/访问器返回包当可信记录。返回仍精确五 own 数据字段，完整
ASCII载荷/本地修订/durable 与原写入比较，投影冻结四字段后交不变严格 adapter。
没有新金融 decoder，JSON/C44字节记录与CRC/锁/原子CAS/目录sync不改变。

队列16、单worker/Context IO边界、invalidate/global STOPPED/未知写停止均保留。
输入预算解析是有界O(n)，RN 在进入 Java 前的数组转换分配不被此模块变成
硬实时；不将调试变体或一个设备的性能当全部平台预算批准。

验证只重跑受影响 transport消费者，保留原45案例的完整期待并增加独立数组
事实，不重复不变 host16、旧strict/67/126、密码学/codec。真实当前wallet/admin
各自UID/Hermes必须核 NUL原生拒绝、完整记录/race/CAS ACK、唯一 PID 强杀后
新runtime完整load/durable=false。调试产品只用于公开新namespace，最后构建
并恢复当前正常无test-entry的两APK/同签名包UID、钱包前台，用户数据不清除。
配置只核密文散列元数据且明示时点，不读秘密内容、API服务或PIN。

原失败报告和415旧对象/原源码快照永久保留；本次仅明确受影响 artifact 更新
版本/hash，未改旧artifact保持原字节，不把改后的旧协议报告冒充v2验收。
完整金融原生再验、hardlink、故障切点/掉电、全部生命周期unknown恢复、密钥/
认证/签名、可信账户/模拟/链/回执、其他平台、专业与F1–F8冻结门槛继续保留。
软件0.0.1，未完成里程碑不打完成标签；Windows取消/安全锁暂缓保持。
