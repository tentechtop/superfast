# Linux race 交接

MANAGER-NODE-012：真实 Linux/amd64 CGO1、Go1.24.6 + 隔离 Linux Zig0.14.1，三份 -race 测试 ELF 的六个现有具名消费者全部通过，0 race report。原构建参数、race/TSAN符号、运行raw和ELF哈希均保存。

详见 [report.md](report.md)、[selection.md](selection.md)、[validation.json](validation.json)、[source-manifest.json](source-manifest.json) 和 [execution-result.json](execution-result.json)。工具官方固定版本/摘要、原下载超时、WSL参数/CC修正、离线元数据补齐失败及最终通过均保留，不重跑已过业务套件。

158份本地源/fixture与Linux复制树、428份原cache文件关联核对；3442个instrumented依赖输入、29外部模块+5本地replace记录、65许可文件记录。节点61源开末不变；旧35保护基线不刷新，34原样+1既有授权shared helper变化单列。无后台进程，现场保留。

只对六项实际执行覆盖成立；其中guard-poison为串行控制检查，不证明所有调度/C内部/整链无race。远程CI/专业/完整冻结/资金/里程碑不提升。未动钱包、设备、root CI/global/manifest/版本。

[最小根CI请求](ci-request.md)：storage/runtime已有race配置不重复加；只请求单写集成者补两个signedjournal消费者的Linux-race调用。本批不直接改根文件或跨对话回信。
