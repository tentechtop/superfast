# 最小共享CI入口请求

本批不修改根CI、schema或共享脚本。请求单写集成者仅在 `scripts/check-node-infra.mjs` 的 `recovery-affected-tests` 选择器中加入本批新测试。

当前约108行：

```js
'^Test(DevelopmentIdentityConsumer|Enrollment|Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment)'
```

请求改为：

```js
'^Test(DevelopmentIdentityConsumer|Enrollment|Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment|RecoverySessionCopiesSnapshotAndClose$)'
```

末尾的`$`仅约束新增分支，旧分支匹配范围保持原样。无需再增加一个完整race job；现有foundation的SUPERFAST_INFRA_RACE开关与CGO1入口保留。本批远程CI未执行，不回填为通过。

单独复核命令（在已有Linux Go1.24.6/CC环境，固定CGO1和GOTOOLCHAIN=local）：

```sh
go -C native/node-runtime test -race -count=1 -timeout=60s -run '^TestRecoverySessionCopiesSnapshotAndClose$' -v ./internal/recovery
```

只运行新增消费者，不重跑旧六项race、kill/拒绝矩阵或钱包/认证材料。新源码仅为 `native/node-runtime/internal/recovery/session_concurrency_linux_test.go`；无新增Submit/签名/网络接口、公开RecordCount字段、协议或资金授权。
