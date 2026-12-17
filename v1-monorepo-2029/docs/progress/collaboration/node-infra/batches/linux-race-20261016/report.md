# Linux race 实际执行交付

MANAGER-NODE-012，2026-10-16。本批补上此前 **not_run** 的 Linux 并发检测：原有六个具名消费者在三份真实 Linux/amd64、CGO1、`-race` 测试 ELF 中执行，**6/6 通过，0 race report**。没有修改节点、storage、signedjournal、crypto、账务或其测试源码，没有新增镜像测试或重复运行旧 kill/拒绝/恢复/密码/native 宿主套件。

## 版本与工具来源

运行于 WSL Ubuntu-22.04，Linux 6.18.33.2-microsoft-standard-WSL2，glibc 2.35，`/tmp` 实际文件系统报告 ext2/ext3、journal 测试报告 f_type=0xef53。默认 WSL 用户实际为 uid/gid 0，未执行 sudo、系统安装或改 PATH/profile/代理。不是 Android/AppUID 或生产系统证明。

没有找到可复用 Linux Go/CC。只在专属构建目录与新建 `/tmp/superfast-linux-race-20261016-sKvcqK` 解压便携工具，校验后才执行：

| 官方工具 | 包长度 | 官方 SHA256 |
| --- | --- | --- |
| Linux amd64 Go1.24.6 | 78583176 | bbca37cc395c974ffa4893ee35819ad23ebb27426df87af92e93a9ec66ef8712 |
| Linux x86_64 Zig0.14.1 | 49086504 | 24aeeec8af16c381934a6cd7d95c807a8cb2cf7df9fa40d359aa884195c4716c |

Go 使用 [官方版本元数据](https://go.dev/dl/?mode=json&include=all) 与 [官方压缩包](https://go.dev/dl/go1.24.6.linux-amd64.tar.gz)，Zig 使用 [官方元数据](https://ziglang.org/download/index.json) 与 [官方压缩包](https://ziglang.org/download/0.14.1/zig-x86_64-linux-0.14.1.tar.xz)。版本、字节和校验资料先锁定在 `toolchain-lock.json`。校验是官方 HTTPS 元数据及 SHA256，不声称独立签名验证。

实际 CC 是本批私有 `cc` wrapper：`zig cc -target x86_64-linux-gnu`，Clang/Zig 版本原输出和 wrapper 字节被保存。最终 go env 的 GOOS=linux、GOARCH=amd64、CGO_ENABLED=1、GOTOOLCHAIN=local、GOWORK=off、GOPROXY/GOSUMDB=off、GOFLAGS=-mod=readonly -buildvcs=false。GOCACHE/GOMODCACHE/GOTMPDIR/GOPATH/Zig caches 均在本批 Linux 临时目录；没有修改全局环境。

Go BSD-3-Clause、Zig MIT 以及分发包内第三方许可证保留；`instrumented-dependency-manifest.json` 保存 65 个工具/实际模块许可或版权文件的哈希，6 个实际工具 ELF 的哈希，以及选定编译依赖。没有新增 Windows 工具链、构建或打包 Windows 产品。Linux Zig 分发包的其他平台支持文件没有被用于 Windows 工作。

## 可复核的执行

`runs/attempt03/commands.json` 保存编译与执行的原命令、开始/结束、退出码、独立 stdout/stderr 和哈希。六个测试的并发程度见 `selection.md`；guard-poison 是串行仪器化控制检查，不把它称为新增并发覆盖。

三个构建均是 `go test -race -c -p 2 -o <ELF> <package>`。每份 ELF 的 `go version -m` 均实际包含 `-race=true`、CGO_ENABLED=1、GOOS=linux、GOARCH=amd64。`file/readelf` 和 `go tool nm` 原输出证明真实 ELF 及 runtime.raceinit/raceread、TSAN 初始化等符号，未以 CGO0 交叉编译替代。

执行现有 test binary，固定精确 `-test.run`，`-test.v -test.count=1 -test.timeout=120s`；GORACE=`exitcode=66 halt_on_error=1 history_size=2`，任一 race/非零退出/FAIL/SKIP 都阻止成功收尾，没有吞掉检测器错误。

| ELF | 顶层通过 | 原始字节 SHA256 |
| --- | --- | --- |
| storage.test | 1 | 5aaf8661598ef1e75964fd1cd0a759dbaed102f81ef2b7fd46c0e8fe741e6e7b |
| boot.test | 3 | 6ff0bad49877ecf5bb0fb181cd35241902b14226fb95012692ab991be57f3649 |
| signedjournal.test | 2 | 8fc5aee1cfd31e6e2064a2e99b41b1fee4822f2fae72ff9f4db990a38aac66e9 |

二进制同时保存在专属 `.build/collaboration/node-infra/linux-race-20261016/` 和 Linux 临时目录。源码使用自有复制树，158 份本地源/模块/fixture 的原始 SHA 开末核对，61 份 runtime 继续冻结。`go list -deps -test -race -json` 的准确构建选择及 Python 原字节核对共 3442 文件、873 个按消费者计的包记录、34 个非主模块记录（29 个外部模块、5 个本地 replace），无缺失的生成文件；包括标准库、Go race syso、Go/C/asm/测试/embed 输入。归档/源码关联在 `source-manifest.before.json` 与 `runs/evidence03/instrumented-dependency-manifest.json`，不用普通非 race 包选择冒充本次实际编译选择。

真实 syscall 不是空壳：storage 对实际 Pebble/WAL 文件 Apply/Get/Close；boot 对真实私有目录、锁、登记日志、marker 和 Pebble 重开；signedjournal 在上述 ext 文件系统执行守卫、持久写、chmod 失败及完整文件核对。只使用现有公开固定 fixture。锁存测试中的一次写失败是原测试显式注入；其余实际文件/锁/同步路径没有被本批 stub 替代。未额外声称 syscall 逐调用 strace 或物理断电耐久证明。

## 失败与修正均保留

1. Windows curl 的 Go 获取校验成功；Zig 同一官方地址传输过慢，180 秒超时（exit28），留下约1.9MB部分文件，绝未解压执行。WSL curl 同官方地址一次获取完整包，原长度与 SHA 匹配；不改用户代理，不使用镜像或无限重试。见 acquisition.json/acquisition-wsl.json 和原 raw。
2. 首次 WSL 默认 shell 吃掉 `$1` 等参数，host-facts exit1；改用 `--exec`，保留 attempt01 原脚本与输出。第二次 CC 版本探测拒绝带 `.2.35` 的 target；改用合法固定 x86_64-linux-gnu，保留旧 wrapper、attempt02 raw。没有改 candidate 源码或关闭 race。
3. 六项 race 已通过后，额外 `go mod verify` 探索更深的旧依赖图，离线 cache 缺少这些固定版本的 `.mod` 元数据，原错误完整保留。一次过宽的自有 metadata 遍历被主动停止，未进入 Linux 执行，现场和停止记录保留；随后仅按 go 报出的固定版本逐项复制已有 Windows cache 元数据。第一次16项界限用尽被保存，再以64项上界接续，实际很快闭合。所有原下载 ZIP、模块版本与 go.mod/sum 均不改、不联网取模块。
4. 最终 storage、boot、signedjournal 的 `go mod verify` 全部 exit0；没有重跑已通过的六个测试。补充元数据清单与精确哈希另存 `module-metadata-supplement.json`，其中重复首项只是相同字节关联。未用本批未使用的宽遍历产物替代已锁定输入。

最终原执行与额外核对分别在 `runs/attempt03/`、`runs/evidence03/`。`execution-result.json` 将初始工具/启动/依赖核对失败与最后通过分开。WSL 启动对既有 localhost 代理的提示原样保留，不修改配置；成功命令的该提示不冒充业务失败。

## 范围与交接

末尾保留现场并核查本批路径无后台进程。`closing-check.json` 记录本地源、Linux复制源、缓存归档、三份 ELF、61 runtime 及旧35 protected 的关联：34原样，journal.go 的1项既有授权 shared helper差异保持单列，不刷新旧保护基线。

这些结果仅表明检测器在本次六个消费者及实际调度下未报告竞争；不证明所有窗口、其他路径或 C 内部无 race，不等于完整节点、P2P/共识/资金已完成。Go 检测器不是 C 库内部线程检查或专业/侧信道审查。远程 CI、Android/AppUID、设备、实际资金及专业前置均未运行/未提升。

精确最小根 CI 请求见 `ci-request.md`，仅交单写集成者处理。本批未改根CI/global/manifest/版本，不创建里程碑提交或标签。无需重复转交历史语音需求；本批没有跨对话发送消息。
