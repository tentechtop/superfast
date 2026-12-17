# Cosmos 0.3.0-preview.15：REST 开关交互

节点运行或外部运行期间，REST 开关按既有策略锁定。请先停止目标节点，再进入「端口与 REST」，启用或关闭 REST、修改端口并保存，随后启动节点；REST 仅监听本机。本版在开关旁直接展示这一要求，修正通用输入框 padding 导致圆点移出轨道、点击区域不清的问题。

本轮只读请求了用户电脑本机 `127.0.0.1:1317` 的节点信息，接口返回当前链 ID；未操作或停止用户节点，未读取用户密钥，也未修改其节点或钱包配置。REST 已运行时，无需因为这次界面修正而立即重启。

在 `../../superfast-node/tmp/superfast-stage-cosmos-ui-APExTs/` 以模拟公开节点状态验证运行中的锁定提示、停止后点击标签开关、轨道 padding、保存、重新进入及 760px / 506px 窄屏。界面截图是模拟状态，不构成真实用户操作或安装器验收。完整 REST 隔离四节点验证参见 [preview.14 记录](cosmos-preview14-delivery.md)，链核心和后端逻辑本轮未改。

`npm run check`、`npm test`（111 项 Node、41 项 Vitest）和 `npm run build` 通过。新 Setup 位于 `release/cosmos/0.3.0-preview.15/windows-x64/superfast-Cosmos-Node-0.3.0-preview.15-Setup-x64.exe`，195,759,098 字节，SHA-256 `fc7ae635c30eda098c43fdeb6685da2a31a72a6dca598843f904b10ad3f82646`。145 个载荷文件、版本、资源、ASAR 源码与核心哈希通过提取核对；包未签名，未执行实际安装、升级或卸载验收。
