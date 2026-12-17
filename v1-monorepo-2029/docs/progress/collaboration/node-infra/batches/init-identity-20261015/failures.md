# 原始失败保留

首次运行 `runs/2026-10-15T13-10-15-088Z`：格式、vet、Linux 构建通过，boot 新切点消费者失败于 intent_opened/intent_written/intent_synced。原 stdout/stderr、退出码及执行源码清单保留；后续 recovery/host/实际进程未在该 run 执行，不能记为通过。

原因：新建根分支 `ReadDir` 的局部 err 遮蔽外层错误变量，意图写入的错误未在分支后传出，继续创建 KV，直到 guard 校验拒绝。没有返回 Session，但违反出错立即停止契约。修复为独立 readErr，意图写入错误沿原路径立即返回。切点测试同时检查真实 sentinel/ErrUnknown，不只判断“启动失败”。修复后使用新 run/源码版本验证，不覆盖本次失败。

`runs/2026-10-15T13-11-39-461Z` 修复后14条命令全部通过，含11个真实进程切点。之后自查增加“完成根只剩空 KV 目录，在打开 Pebble 前拒绝”的必要边界与新用例，因此该 run 仅覆盖其当时源码，未覆盖后续版本。

`runs/2026-10-15T13-14-34-141Z` 新的空库拒绝通过，旧私有 HALT 未知写 fake 的重开用例失败：fake 只在 map 记了数据，物理 KV 目录仍为空，新的 guard 正确在打开它前拒绝。修正该单元消费者为直接验证新 map handle 的 HALT 检查，不制造虚假的物理引擎文件；真实跨进程重开仍由真实 Pebble 的 HALT ACK→SIGKILL→CLI 消费者覆盖。该 run 后续消费者未运行，原失败输出不覆盖。
