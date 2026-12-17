# superfast 节点工具包

`superfast-node/utils` 提供编码、密码学、HD 钱包、网络地址与日志工具。链上值对象、账户和交易消息属于 `structure`；不通过工具包重新定义这些领域类型。

## 包与文件

| 位置 | 当前职责 |
| --- | --- |
| `utils/encoding.go` | Base58、Base64、Hex、short_vec compact-u16 |
| `utils/bytes.go` | 整数大小端转换、字节复制、拼接与反转 |
| `utils/crypto.go` | 安全随机数、常量时间比较、SHA 与 HMAC |
| `utils/ed25519.go` | Ed25519 密钥、签名与验签 |
| `utils/bip39.go`、`bip39_english.txt` | BIP-39 英文助记词、熵与种子 |
| `utils/hd_wallet.go` | SLIP-0010 Ed25519 硬化派生与 superfast 钱包地址 |
| `utils/ecc_with_aes_gcm.go` | X25519、HKDF-SHA256 与 AES-256-GCM |
| `utils/multi_address.go` | TCP / QUIC P2P 地址解析与构建 |
| `utils/logger.go`、`log_runtime.go`、`log_rotation.go`、`log_redaction.go` | slog、文件轮转、保留时间与敏感字段处理 |
| `structure/value.go`、`signature.go` | 固定长度公钥、哈希与签名 |
| `structure/keypair.go` | `SuperfastKeyPair`、32 字节 seed、64 字节 secret key |
| `structure/pda.go` | 确定性程序地址及 bump seed |
| `structure/transaction.go` | `SuperfastMessage`、交易编码、签名输入与边界 |

## 编码与签名

```go
import "superfast-node/utils"

encoded := utils.Base58Encode([]byte("superfast"))
decoded, err := utils.Base58Decode(encoded)
_ = decoded
_ = err
```

整数函数的名称明确指定字节序；`Uint64ToBytes` 与 `Uint64ToBytesLE` 不能互换。short_vec 继续使用本链既有 compact-u16 编码。无效 Base58、Hex 和长度输入必须处理返回的错误。

```go
pair, err := utils.GenerateEd25519KeyPair()
if err != nil {
    return err
}
message := []byte("superfast example")
signature, err := utils.Ed25519Sign(pair.PrivateKey, message)
if err != nil {
    return err
}
valid := utils.Ed25519Verify(pair.PublicKey, message, signature)
_ = valid
```

`utils.Ed25519KeyPair.PrivateKey` 是 32 字节 seed。链上类型使用 `structure.KeyPairFromSeed`、`KeyPairFromSecretKey64` 和 `SuperfastKeyPair.SecretKey64()`；64 字节 secret key 的格式仍为 `seed + publicKey`，加载时核对两者一致。示例不输出密钥。

## HD 钱包兼容

当前接口为 `GetSuperfastAddress`、`GetSuperfastKeyPair`、`GetSuperfastKeyPairFromMnemonicString`、`GetSuperfastKeyPairFromSeed`、`GetSuperfastKeyPairFromSeedAndPath` 与 `SuperfastDerivationPath`。

默认路径保持 `m/44'/501'/accountIndex'/addressIndex'`。品牌变更不修改 coin type 501、SLIP-0010 主密钥盐、既有助记词、账户地址或私钥；不能因更名重新生成用户账户。`GetSuperfastAddress` 返回 Base58 原始公钥，钱包显示前缀仍由钱包自己的地址规范处理。

## 加密、PDA 与网络

X25519 使用本地私钥和对端公钥执行协商；AES-GCM 的随机 nonce、盐、AAD 和密钥长度必须遵守现有调用约定。不得在日志或配置说明中写入真实私钥。

PDA 属于 `structure`，使用 `CreateProgramAddress`、`FindProgramAddress`、`CreateWithSeed`；保留原派生输入和域字节。multi-address 解析和生成属于 `utils`，不能仅根据字符串前缀跳过协议、IP、端口及 peer ID 校验。

日志的实际配置和轮转语义见 [日志说明](../docs/logging.md)。

## 本地验证

在 `superfast-node` 目录运行：

```powershell
go test -count=1 ./utils ./structure
go test -race -count=1 ./utils ./structure
```

第二条需要启用 CGO 并提供可用 C 编译器。完整格式、依赖、静态检查、功能测试和构建入口为 `tools/quality.ps1`。实际通过情况以当前验证记录为准，迁入文档中的历史结果不作为本轮证明。
