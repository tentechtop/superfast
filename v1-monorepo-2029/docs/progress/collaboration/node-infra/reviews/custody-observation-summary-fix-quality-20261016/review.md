# MANAGER-NODE-022：FIX016 定向源码核对

结论：接受本次固定输入的有限源码比对。020-Q1、020-Q2 的定向修订在源码层面已补齐，未发现明确新增的可操作问题。这不是 Android 运行验证、完整安全验收或原 015/F001 的关闭。

输入为 candidate 0.66.2 的 closure.json，raw SHA-256 为 7256a2801c363c3f4467f66aa542091ba035f6e75cb40eab98af38cfea428886。保留 4 份精确只读源码快照及 4 份原始 preimage；另核对未变的 Observer 接口两份身份，以及 25 class、8 raw、1 java-execution、4 diff。FIX017 及当前 check.cjs 内容不在本次范围。

## 020-Q1

Summary 第 30–39 行检查外层事实的一致性，包括目录缺失却报告记录/待处理/guard、记录缺失却报告 guard 或非零 revision。第 42 行先处理未知结果；第 52–64、82–87 行按 complete 将不完整读取中的 false/0 标为未知，同时保留已经观察到的 true/非零事实。允许先有 key、后有 ciphertext 的状态仍保留。权限字段仍为 final false，177 字节内部观察数据没有被当作可解释授权。

公开测试第 83–101 行新增 2 组、48 项定向检查。独立只读协作者核对了本项相同源码与 preimage，未发现明确新增缺陷。

## 020-Q2

Request 的 Delivery 第 61–87 行将终止请求、停止 worker 和释放生命周期拆成不依赖 UI 投递的收尾路径；两项 disposer 分别尝试一次，即使前项抛错也会尝试后项，错误记录为 cleanupFailed。abandon/drainClosed 清除 busy 预留，晚到结果不能重新开始读取或覆盖终态。

Panel 使用预建 Delivery、弱引用 UI 回调与生命周期目标。refresh、worker、deliver、attach 的 finally 覆盖提交失败、投递失败、异常构造或投递抛错后的非 UI 收尾。StopWorker 先 shutdown，再清空待执行队列；Lifecycle 先清弱目标和本地 application 引用，再尝试注销。工作线程仅尝试投递主线程关闭动作，不直接 render 或调用 requireMain 的 close；构造 observer 仍读取 getContext()。

公开测试第 103–139 行新增 4 组、31 项检查，涵盖供应器返回 false、合成异常、两项 disposer 失败及关闭后晚到结果。它们证明普通 Java 控制流的定向行为，不能证明实际 Handler、执行器、Application 或真实 OOM 行为。

## 证据与限制

作者已保存的 stdout 为 16 组、232 项：原 10/153，加新 6/79。4 条已记录 Java 命令均为 exit 0；本核对仅读取与核对其摘要、原始文件及哈希，没有重新执行。原 020 的检查和问题记录保持原样。

执行器中的实际 IO 任务仍可能持有 Panel，弱回调只消除 worker 返回后排队回调/生命周期注册的强持有路径。终态不等于中断 IO，cleanupFailed 不等于成功释放，也不承诺并发 disposer 已全部返回或极端资源故障时绝对释放。Android Handler/Activity、生命周期注销、JNI/AppUID、真实资源失败及专业安全验证均 not_run。

本批只写本 review 目录及 node-infra/status.json、handoff.md。节点运行时 62 文件未修改；钱包、手机、全局交接、manifest、根配置、版本、提交和标签均未修改。Windows 产品构建继续取消；不提升协议冻结、资金授权或任何产品里程碑状态。
