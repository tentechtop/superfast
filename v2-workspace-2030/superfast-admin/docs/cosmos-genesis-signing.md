# 外部验证者创世签名包

创世草稿中的「导出签名包」生成一个 JSON 文件，包含公开 `plan` 和一个固定验证者 `packet`。`packet.signDoc`、`body`、`auth` 都是 base64；验证者钱包只需要对 `signDoc` 的原始字节按链的 `eth_secp256k1` Direct 签名规则签名，再把 64 字节低位 `r || s` 签名编码为 base64 写入 `packet.signature`，保持 `plan`、`planHash`、`body`、`auth`、`publicKey` 和 `owner` 原样不变。

面板导入时会重新根据完整公开创世计划构造唯一的 `MsgCreateValidator`，校验压缩公钥与 `owner`、链 ID、节点共识公钥、节点 ID、P2P 端口、质押金额、佣金、最小自质押、memo 和计划摘要；任何字段被改动、签名者不匹配、签名格式不正确或签名不是低位 `s` 都会拒绝。签名包不含助记词、私钥、软件密码或节点密钥。

外部钱包若只提供 Cosmos SDK 的 SHA-256 Direct 签名，而不能为 Cosmos EVM 的 `eth_secp256k1` 公钥执行 Keccak-256 签名，不能直接用于这个包；请使用能导出匹配压缩公钥的离线签名器，并在导入前核对计划摘要。当前仓库验收使用独立临时钱包模拟了该算法和篡改拒绝，尚未连接硬件钱包或第三方钱包 UI。
