# 依赖安全前置复核 · 2026-10-16

MANAGER-WALLET-013。一次官方 npm audit 已完成，真实退出码 `1`：仍为 **30 high / 5 moderate**。35 是传递传播的受影响包项，两项叶子公告；安全阻断 B-SEC 保持，未实施依赖修复。

## 官方事实与缺项

| 叶子包 | 当前锁定/installed | 公告受影响范围 | 公告补丁版本 |
| --- | --- | --- | --- |
| braces | 3.0.3 | <=3.0.3 | 未列出 |
| sprintf-js | 1.0.3 | <=1.1.3 | 未列出 |

来源：[braces GitHub Reviewed advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)、[sprintf-js GitHub Reviewed advisory](https://github.com/advisories/GHSA-hp3w-g68c-fv3c)。两份原始公告均明确 `Patched versions: None`。URL、发布/更新时间及实际获取时窗保存于同名目录 `official-source-observations.json`；时窗由本次 audit 完成与事实文件创建时间限定，浏览返回的精确到达时间未独立记录。

浏览工具分别访问两个官方 registry `/latest` 元数据端点时返回不可访问，原失败文字已保存。没有换工具、权限、环境或措辞重试；**最新发布版本未核实**。官方 registry audit 本身成功返回漏洞报告，不能把这项元数据失败解释为 audit clean。

## 依赖与暴露边界

- `braces@3.0.3` 的直接父包为 `micromatch@4.0.8`（`^3.0.3`），经 CLI/fast-glob、Metro/Jest 等路径进入。fast-glob 中有真实普通 brace expansion 调用；Metro watcher 的普通匹配不等于已触发同一 API。
- `sprintf-js@1.0.3` 的直接父包为 load-nyc-config 内的 `argparse@1.0.10`（`~1.0.2`），代表链为 RN → babel-jest → babel-plugin-istanbul → load-nyc-config → 嵌套 js-yaml/argparse。实际 CLI help/error formatter 调用存在；通过 js-yaml 库读取配置不等于执行它的 CLI。
- 两者同时存在根 dev 工具路径和应用 `react-native` production dependency 元数据路径，不能称为纯 dev 并据此通过安全。未发现业务直接导入，但设备 bundle/不可信输入实际触达均未证实，也未证明不可达。

直接父边、代表祖先路径、调用位置及 21 个输入 hash 见 `local-dependency-review.json`。代表祖先路径不穷举所有组合；lock integrity 是原值记录，没有重新下载 tarball 或据此宣称新的完整性证明。

## 本批处置

没有建立当前栈兼容的已修复版本，因此 package.json、package-lock.json、版本和 integrity 原字节保持，无最小修复 diff。审计提出 RN `0.88.0` / RNW `1.0.0` 的主版本迁移建议，未作为兼容修复实施；保留当前 RN `0.84.1` / RNW `0.84.0`。没有 force fix、盲目 override、忽略公告、移除平台依赖或使用 prod-only 改变计数。

命令显式官方 registry，单请求 15 秒、零重试、进程总界 45 秒；使用预先指定的任务本地 npm cache。完整 stdout/stderr、开始结束时间与原退出码保存。npm 新主版本 notice 仅保留，没有升级工具。无版本/lock更改，故未安装依赖、运行生命周期脚本、重复 audit-after、构建或测试。未操作设备、用户配置/数据、凭据、原015或漏洞样例。

B-SEC 风险消除数为零；专业安全、F001、完整冻结、认证、创建/导入及资金闭环仍未完成。candidate `0.68.0` / 549 draft artifacts、839 源和软件 `0.0.1` 保持，无完成里程碑、tag、push 或发行。准确闭包与交接见 `closure.json`、`handoff.json`。
