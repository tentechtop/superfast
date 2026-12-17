# 持续稳定性观察：2026-10-25 启动

## 16:57 新异常：手机 USB 通道离线

16:57:13 监督器记录手机对应的本机 ADB 子进程退出，随后手机 RPC 不可用；16:58/16:59 检查时 ADB 显示 offline。尚不能据此判定远端核心自身崩溃，也不能把手机部分记为连续 24 小时稳定。四个 Windows 验证者仍在推进，16:58 采样均到高度 3006。已保留 stability-events.jsonl 及 phone-disconnect-20261025-1657.json，未自动重启手机或替换测试目录；Windows 持续观察继续。

状态：**运行中，未完成 24 小时验收**。用户要求保持节点运行观察稳定性。首轮按 24 小时执行；截至启动后约 103 秒，四个 Windows 验证者与小米 Termux 全节点均到高度 488，三次五节点同块/同状态根核对通过，四笔真实签名转账最终确认，当前没有活跃告警。此为初始观察，不代表长期稳定性已通过。

- 开始：2026-10-25 16:47:00（Asia/Shanghai）。计划结束：2026-10-26 16:47:00。
- 隔离目录：F:\workSpace2030\superfast\superfast-node\tmp\superfast-stage-stability24h-20261025-164659-c531bca9。
- 监督器启动 PID：64020，仅供记录；操作前仍须核实当前命令和所属目录，不能仅凭 PID 停进程。
- 手机：小米型号 2211133C，Termux UID 10102，新的私有目录 /data/data/com.termux/files/home/superfast-stage-*，不采用旧节点。手机最初 offline，定向重连并等待后已在线。
- 核心采用最终 preview.13 包内二进制。Windows SHA-256 ada5ed73ed966a790098635a9562a5d5c6756141ca097a63eb31b64f194e7bc7；arm64 af5a6a750a0a4e31f532afbeca0bec6d792bb4319bcb3118611553b3fa38c320。没有修改核心、发行规则、签名或法定人数要求。

## 如何观察和停止

在管理端工作目录执行：

```powershell
$taskRun = Get-Content .local/active-stability.json -Raw | ConvertFrom-Json
node tools/stability-run.mjs status $taskRun.stage
# 需要结束本轮时：
node tools/stability-run.mjs stop $taskRun.stage
```

stop 只写入本轮停止请求，监督器关闭自己持有的私有 stdin 管道，等待节点关闭账本，移除本轮 USB 通道并检查端口。不能把创建 stop.request 当成已经停机；须等状态变为 stopped/failed 并检查 cleanupErrors。不会强杀或接管其他进程。

本轮在后台持续运行，每 10 秒为目标采样间隔；实际查询/资源收集耗时会记录。每 30 秒核对五个节点同一已最终确认区块及状态根，每分钟保存 Windows CPU/内存/句柄、账本目录体积及手机进程/电池原始遥测。每五分钟发四笔新的合成账户签名转账并等四验证者最终确认。不是压力 TPS 测试、实网延迟 SLA 或公网验证。

文件均在本轮隔离目录：

| 文件 | 内容 |
| --- | --- |
| stability-status.json | 最近采样、阶段、进程 ID、节点高度、共识核对、手机状态、资源和累计异常 |
| stability-samples.jsonl | 逐次状态及 RPC/进程异常，不能只看最后一次成功 |
| stability-resources.jsonl | 资源时间序列，可检查内存和磁盘增长趋势 |
| stability-events.jsonl | 启动、告警变化、签名转账和停机事件 |
| ownership.json | 仅本轮进程、目录及新增 ADB 映射，便于核实清理边界 |
| logs/node*/node.log | 核心原有轮转日志，保留既定大小/份数限制 |

手机密钥只在本轮新目录生成；其配置/身份、Windows keys/private-plan、日志等不提交、不打包。状态记录只包含公开元数据与进程/电池遥测。Termux 命令设置 umask 077。

监测识别：RPC 连续 30 秒不可用、最终确认 90 秒无进展、持续落后超过 64 块、已最终确认高度回退、身份变化、进程退出及同块状态根不一致。不会自动重启来掩盖故障。USB 断开需要区分传输通道不可用与已经证实的远端进程退出。

达到时限或用户请求后安全结束。主机剩余空间少于 20 GiB、本轮本机目录超过 64 GiB、手机剩余空间少于 2 GiB，以及身份/最终状态不一致会触发保护停机并记录失败，不能记为完成稳定性验收。磁盘体积采样允许 LevelDB 正常压缩期间删除文件，不把该竞态当成节点故障。

## 自检和持续复查

新增 tools/stability-run.mjs、stability-observer.mjs 及专项测试；运行前 npm run check、npm test（44 Node/26 DOM）、npm run build 通过，异常判定两项专项测试通过。第一次 45 秒自检发现监测端手机端口检查的 shell 最终返回码错误，已修正；第二次使用全新链和全新手机目录，五节点同块同根、安全 EOF 结束、主机/手机端口释放、通道清理实测通过。短自检不是 24 小时结果。

已创建当前聊天的每 10 分钟巡检（ID superfast-24），正常无变化时保持安静，新异常、需用户操作或结束时报告。巡检检查监督器与最新采样，超过两分钟无新采样不能视作健康；完成后汇总实测窗口和所有异常，更新验收文档并停用巡检。

电脑需保持开机，Codex 应用保持运行以执行定时复查，手机保持 USB/ADB 连接。未修改系统休眠、手机电池优化、后台保活或网络暴露设置。此处是 USB 回环下手机全节点的持续运行，不是脱离 USB 的独立后台、手机验证者或 NAT/WAN 验收。

正式稳定性结论以完成后的实际时长、逐次记录、五节点核对次数、交易回执、故障及清理结果为准，不能预先写为“24 小时通过”。
