# M0.03 共享运行连接行为验证

本批只修改 `tests/runtime-connection.test.cjs`，针对根代理新增的 `RuntimeConnection` 公共 API 验证状态和故障恢复。首次 14/14 通过后增加了“旧响应在新请求仍等待时也不能短暂覆盖页面状态”的回归场景，单文件 15/15 通过。独立只读审查发现真实 HTTP 取消例的 arrival 等待无界，已给该测试增加 12000ms timeout，随后完整执行 **`npm run test:client`，19/19，0 失败、0 跳过**，覆盖既有 4 项及新增 15 项。共享 TypeScript 构建与限定 Prettier 检查也通过；各次日志均保留。

测试通过可控、刻意不遵守 AbortSignal 的迟到传输复现旧成功与旧失败覆盖风险，验证新完成/新等待状态、编辑清空、取消、后台禁止查询及 dispose。15 秒默认过期边界、完成时间和旧过期计时器被刷新替换使用 Node 测试时钟，验证 stale 标签与订阅通知，不进行自动轮询。注入 request 仅用于这些竞态和时钟快照 fixture。

非法 JSON、未知接口版本、错误宣称账本能力、默认约 5 秒超时及取消使用实际 loopback HTTP 服务和默认 SDK，没有注入替代 request。状态分别为 INVALID_RESPONSE、TIMEOUT、取消后 idle，均没有遗留 status 作为成功快照。

真实节点集成仅运行已有 `.build/superfast-node.exe`，没有构建。最终完整回归的独立测试端口为 `http://127.0.0.1:14107`，自有 PID `61592` 停止后由 `64140` 在同地址重启；实例 ID 从 `4b06c646a821eaae9725db20c07297c197d09699911f6d748e1f1621be9d274d` 变为 `bdf29ad1652fa8829df3f00cb06e96096e5802e7b94609dbefa282af8c13c0ac`。钱包 clear 没有改变管理连接状态；停服后管理连接返回 UNAVAILABLE，再逐端手动重连读到新实例。三次新测试运行的六个自有节点 PID 均已退出；完整回归后的节点进程清单仅剩既有 PID116648 / 19100服务，既有集成测试的临时节点也没有遗留。已有手机节点服务及 USB 转发未改动。

`runtime-connection-results.json` 保存实际命令、结果、源码/编译 SDK/既有节点文件的运行后 SHA256、三次进程诊断与退出核对及独立审查修复。`tests.log` 保存最终完整回归输出；`runtime-connection-tests.log`、`runtime-connection-tests-first-run.log`、`build-shared.log` 保存前两次限定验证输出。

这些证据覆盖共享只读查询状态机和实际 HTTP/节点进程，不能替代 Android 页面、真实后台恢复、工作区与可访问性验收。节点仍返回 `chain=null`，账本、共识、交易及管理权限能力为 false；Windows 交付继续停止，未启动安装器或任何 Windows 构建。
