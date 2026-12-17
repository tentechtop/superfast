# 实体手机与节点存储前置 · 2026-10-15

用户要求在真实手机继续 Superfast。实际设备 `11785d69` 为 2211133C、Android API36、ARM64、4096 字节页；目标钱包包名 `com.superfastwallet.preview`，UID10209。正常 ARM64 包使用现有 Android/JDK/Gradle/NDK 离线构建、结构及源码核对通过，`install -r` 后同 UID 启动；设备数据、API 配置与安全锁未改。原安装证据在同名目录，后续首页版本见 Agent 首页记录。模拟器未操作。

新增 `native/node-storage` 独立 Go 模块，参考 sol 实际 Pebble 工程模式，锁定同一 Pebble 1.1.5，保留 Apache-2.0 许可。实现读取复制、整批先校验、同步原子提交、排他目录打开、关闭协调及提交错误后停止服务。没有引入旧链账户、共识、VM、隐私或部署配置，也未改节点生产入口及其依赖。

实际验证：

| 范围 | 结果与证据 |
| --- | --- |
| Linux amd64 ELF / WSL | 三个行为组及 child helper 通过，`storage-linux-second.stdout.raw` / `.stderr.raw`；首轮 PowerShell 参数转义失败保留，未当作行为通过 |
| Android ARM64 / NDK | ELF 在实体手机 shell UID2000 的专用 `/data/local/tmp/superfast-storage-20261015` 执行；三个行为组及 helper 通过，`storage-android-tests.raw` |
| 同步 ACK 后强杀重开 | 真实子进程同步成功后被杀，重开读取两个完整键值，属于以上行为组；不是物理断电 |
| 依赖及静态检查 | `go mod verify`、`go vet` 实际退出0，原输出 `storage-mod-verify.raw` / `storage-vet.raw` |
| CI | foundation 增加独立模块 verify/vet/race 配置；远程未运行 |

`TestConcurrentUseAndClose` 覆盖竞争尝试和关闭错误边界，没有证明所有 goroutine 都在关闭前执行了磁盘 I/O。race 实测、真实磁盘故障/掉电、独立工程审查及专业审查均未完成。Android 是 shell 测试进程，不是节点 App UID、移动服务或共识节点。模块不提供可信链状态、签票防双签、资金授权或最终性。

注册属于 draft 必要前置。未完成 M0，也没有完成里程碑标签、正式发行或主网上线。
