# 根 CI 的最小变更请求（单写集成者处理）

本批未编辑根 CI、脚本或依赖锁，未触发远程 CI；remote CI = **not_run**。本地证据是 Linux Go1.24.6、CGO1、真实 `-race` ELF 运行，不能回填为远程 CI 已通过。

读取的 `.github/workflows/foundation.yml` 已有 `SUPERFAST_INFRA_RACE=1` 的主 check，以及 native/node-storage 的 `go test -race ./...`；不请求再添加一套相同 storage/runtime 全量步骤。`scripts/check-node-infra.mjs` 现有 race 开关由集成者维护。

唯一必要的新调用是给已有 signed-journal Linux 步骤增添两个并发/poison 消费者的 race 检查，保留现有普通完整检查及 fixture env。请求修改文件仅 `.github/workflows/foundation.yml`，在现有 “Check signed development account journal on real Linux files” 步骤之后加：

```yaml
      - name: Race-check selected signed journal consumers
        if: runner.os == 'Linux'
        env:
          CGO_ENABLED: '1'
          GOTOOLCHAIN: local
          GOFLAGS: -mod=readonly
          GORACE: exitcode=66 halt_on_error=1 history_size=2
          SUPERFAST_SIGNED_JOURNAL_VECTORS: ${{ github.workspace }}/tests/vectors/transactions/signed-journal-v0.1.json
        run: |
          go version
          cc --version
          go env GOOS GOARCH CGO_ENABLED GOTOOLCHAIN CC
          go -C tests/protocol/account-signed-journal-candidate test -race -count=1 -timeout=120s -run '^Test(SignedSameNonceCompetitionAndSharedClose|SignedGuardFailurePoisonsCopiesWithoutASecondWrite)$' -v .
```

沿用当前 setup-go 的项目 go.mod 固定 1.24.6、Linux runner 的实际 C compiler；保留工具版本和原始输出。命令失败必须使步骤失败，不用 CGO0/关闭 race 或 `continue-on-error` 替代。CI 的编译器与本地 Zig 不同，需要记录其真实身份，不能继承本地 ELF 摘要。

如要单独复核本批其余两个入口，可只调用以下选定集合；它们是排查/复核命令，不请求在已有全量 race 后重复添加：

```sh
go -C native/node-storage test -race -count=1 -timeout=120s -run '^TestConcurrentUseAndClose$' -v .
go -C native/node-runtime test -race -count=1 -timeout=120s -run '^Test(SessionCopiesShareConcurrentCloseAndSnapshots|TerminalFaultConcurrentCopiesAndRepeatedRelease|EnrollmentResumeOnlySealedImageAndOwnedCAS)$' -v ./internal/boot
```

只登记相关运行证据；不提升协议冻结、P2P、资金或里程碑状态。
