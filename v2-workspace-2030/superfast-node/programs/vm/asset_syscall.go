package vmprogram

import (
	"fmt"

	"superfast-node/codec/borsh"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

const (
	assetStateVersion        = uint16(1)
	maxAssetInstructionBytes = 768
	MaxAssetStateBytes       = 1024
	maxAssetStateBytes       = MaxAssetStateBytes
	maxAssetNameBytes        = 64
	maxAssetSymbolBytes      = 16
	maxAssetURIBytes         = 256
)

type AssetInstructionType uint32

const (
	AssetInstructionInitializeFungible AssetInstructionType = iota
	AssetInstructionInitializeNFT
	AssetInstructionInitializeAccount
	AssetInstructionMintTo
	AssetInstructionTransfer
	AssetInstructionBurn
	AssetInstructionApprove
	AssetInstructionTransferFrom
)

type AssetKind uint8

const (
	AssetKindFungible AssetKind = iota + 1
	AssetKindNFT
)

type AssetAccountKind uint8

const (
	AssetAccountKindMint AssetAccountKind = iota + 1
	AssetAccountKindBalance
	AssetAccountKindAllowance
)

// AssetInstruction 描述 VM 资产合约 ABI + ERC20-like 和 NFT 共用同一二进制入口。
type AssetInstruction struct {
	Type     AssetInstructionType
	Amount   uint64
	Decimals uint8
	Name     string
	Symbol   string
	URI      string
}

// AssetMintState 保存合约 mint 状态 + 由部署后的 VM 程序账户独占写入。
type AssetMintState struct {
	Version   uint16
	Kind      AssetKind
	Decimals  uint8
	Authority structure.PublicKey
	Supply    uint64
	MaxSupply uint64
	Name      string
	Symbol    string
	URI       string
}

// AssetBalanceState 保存用户资产余额 + owner 字段用于 VM 合约内授权检查。
type AssetBalanceState struct {
	Version uint16
	Mint    structure.PublicKey
	Owner   structure.PublicKey
	Amount  uint64
}

// AssetAllowanceState 保存 ERC20-like 授权额度 + transfer_from 按该账户扣减。
type AssetAllowanceState struct {
	Version  uint16
	Source   structure.PublicKey
	Mint     structure.PublicKey
	Owner    structure.PublicKey
	Delegate structure.PublicKey
	Amount   uint64
}

// NewAssetInitializeFungibleInstruction 创建 ERC20-like 初始化指令 + 元数据写入合约状态账户。
func NewAssetInitializeFungibleInstruction(decimals uint8, name string, symbol string) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionInitializeFungible, Decimals: decimals, Name: name, Symbol: symbol}
	return instruction, instruction.Validate()
}

// NewAssetInitializeNFTInstruction 创建 NFT 初始化指令 + NFT 固定 decimals=0 且 max supply=1。
func NewAssetInitializeNFTInstruction(name string, symbol string, uri string) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionInitializeNFT, Name: name, Symbol: symbol, URI: uri}
	return instruction, instruction.Validate()
}

// NewAssetInitializeAccountInstruction 创建余额账户初始化指令 + owner 必须签名。
func NewAssetInitializeAccountInstruction() AssetInstruction {
	return AssetInstruction{Type: AssetInstructionInitializeAccount}
}

// NewAssetMintToInstruction 创建铸币指令 + mint authority 必须签名。
func NewAssetMintToInstruction(amount uint64) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionMintTo, Amount: amount}
	return instruction, instruction.Validate()
}

// NewAssetTransferInstruction 创建转账指令 + source owner 必须签名。
func NewAssetTransferInstruction(amount uint64) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionTransfer, Amount: amount}
	return instruction, instruction.Validate()
}

// NewAssetBurnInstruction 创建销毁指令 + source owner 必须签名并扣减 supply。
func NewAssetBurnInstruction(amount uint64) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionBurn, Amount: amount}
	return instruction, instruction.Validate()
}

// NewAssetApproveInstruction 创建授权指令 + delegate 后续可 transfer_from。
func NewAssetApproveInstruction(amount uint64) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionApprove, Amount: amount}
	return instruction, instruction.Validate()
}

// NewAssetTransferFromInstruction 创建授权转账指令 + delegate 必须签名。
func NewAssetTransferFromInstruction(amount uint64) (AssetInstruction, error) {
	instruction := AssetInstruction{Type: AssetInstructionTransferFrom, Amount: amount}
	return instruction, instruction.Validate()
}

// Validate 校验资产指令 + 防止畸形元数据和零金额进入合约执行。
func (instruction AssetInstruction) Validate() error {
	if len(instruction.Name) > maxAssetNameBytes {
		return fmt.Errorf("asset: name too long")
	}
	if len(instruction.Symbol) > maxAssetSymbolBytes {
		return fmt.Errorf("asset: symbol too long")
	}
	if len(instruction.URI) > maxAssetURIBytes {
		return fmt.Errorf("asset: uri too long")
	}
	if instruction.Type >= MarketCreate {
		return validateMarketInstruction(instruction)
	}
	if instruction.Type >= RewardInitialize {
		return validateRewardInstruction(instruction)
	}
	if instruction.Type >= RWAInitialize {
		return validateRWAInstruction(instruction)
	}
	if instruction.Type >= FundInitialize {
		return validateFundraiserInstruction(instruction)
	}
	if instruction.Type >= StableInitialize {
		return validateStablecoinInstruction(instruction)
	}
	switch instruction.Type {
	case AssetInstructionInitializeFungible:
		if instruction.Symbol == "" {
			return fmt.Errorf("asset: symbol is required")
		}
		return nil
	case AssetInstructionInitializeNFT:
		if instruction.Name == "" || instruction.Symbol == "" || instruction.URI == "" {
			return fmt.Errorf("asset: nft metadata is required")
		}
		return nil
	case AssetInstructionInitializeAccount:
		return nil
	case AssetInstructionMintTo, AssetInstructionTransfer, AssetInstructionBurn, AssetInstructionApprove, AssetInstructionTransferFrom:
		if instruction.Amount == 0 {
			return fmt.Errorf("asset: amount is zero")
		}
		return nil
	default:
		return fmt.Errorf("asset: invalid instruction type %d", instruction.Type)
	}
}

// MarshalBinary 序列化资产指令 + 部署后的合约以该 ABI 读取调用参数。
func (instruction AssetInstruction) MarshalBinary() ([]byte, error) {
	if err := instruction.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxAssetInstructionBytes)
	writer.WriteUint32(uint32(instruction.Type))
	writer.WriteUint64(instruction.Amount)
	writer.WriteUint8(instruction.Decimals)
	if err := writer.WriteString(instruction.Name); err != nil {
		return nil, fmt.Errorf("asset: encode name: %w", err)
	}
	if err := writer.WriteString(instruction.Symbol); err != nil {
		return nil, fmt.Errorf("asset: encode symbol: %w", err)
	}
	if err := writer.WriteString(instruction.URI); err != nil {
		return nil, fmt.Errorf("asset: encode uri: %w", err)
	}
	return writer.Bytes(), nil
}

// UnmarshalAssetInstructionBinary 反序列化资产指令 + 解码后继续校验业务边界。
func UnmarshalAssetInstructionBinary(data []byte) (AssetInstruction, error) {
	reader := borsh.NewReader(data, maxAssetInstructionBytes)
	instructionType, err := reader.ReadUint32()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode instruction type: %w", err)
	}
	amount, err := reader.ReadUint64()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode amount: %w", err)
	}
	decimals, err := reader.ReadUint8()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode decimals: %w", err)
	}
	name, err := reader.ReadString()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode name: %w", err)
	}
	symbol, err := reader.ReadString()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode symbol: %w", err)
	}
	uri, err := reader.ReadString()
	if err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode uri: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return AssetInstruction{}, fmt.Errorf("asset: decode eof: %w", err)
	}
	instruction := AssetInstruction{
		Type:     AssetInstructionType(instructionType),
		Amount:   amount,
		Decimals: decimals,
		Name:     name,
		Symbol:   symbol,
		URI:      uri,
	}
	return instruction, instruction.Validate()
}

// MarshalBinary 序列化 mint 状态 + 固定字段顺序保证跨节点确定性。
func (state AssetMintState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxAssetStateBytes)
	writer.WriteUint8(uint8(AssetAccountKindMint))
	writer.WriteUint16(state.Version)
	writer.WriteUint8(uint8(state.Kind))
	writer.WriteUint8(state.Decimals)
	writer.WriteFixedBytes(state.Authority[:])
	writer.WriteUint64(state.Supply)
	writer.WriteUint64(state.MaxSupply)
	if err := writer.WriteString(state.Name); err != nil {
		return nil, fmt.Errorf("asset: encode mint name: %w", err)
	}
	if err := writer.WriteString(state.Symbol); err != nil {
		return nil, fmt.Errorf("asset: encode mint symbol: %w", err)
	}
	if err := writer.WriteString(state.URI); err != nil {
		return nil, fmt.Errorf("asset: encode mint uri: %w", err)
	}
	return writer.Bytes(), nil
}

// Validate 校验 mint 状态 + 防止 NFT 供给和元数据约束被破坏。
func (state AssetMintState) Validate() error {
	if state.Version != assetStateVersion {
		return fmt.Errorf("asset: unsupported mint version %d", state.Version)
	}
	if state.Authority.IsZero() {
		return fmt.Errorf("asset: authority is empty")
	}
	if len(state.Name) > maxAssetNameBytes || len(state.Symbol) > maxAssetSymbolBytes || len(state.URI) > maxAssetURIBytes {
		return fmt.Errorf("asset: metadata too long")
	}
	switch state.Kind {
	case AssetKindFungible:
		return nil
	case AssetKindNFT:
		if state.Decimals != 0 {
			return fmt.Errorf("asset: nft decimals must be zero")
		}
		if state.MaxSupply != 1 || state.Supply > 1 {
			return fmt.Errorf("asset: invalid nft supply")
		}
		if state.Name == "" || state.Symbol == "" || state.URI == "" {
			return fmt.Errorf("asset: nft metadata is incomplete")
		}
		return nil
	default:
		return fmt.Errorf("asset: invalid kind %d", state.Kind)
	}
}

// UnmarshalAssetMintStateBinary 反序列化 mint 状态 + 供合约执行和测试读取。
func UnmarshalAssetMintStateBinary(data []byte) (AssetMintState, error) {
	reader := borsh.NewReader(data, maxAssetStateBytes)
	kind, version, err := readAssetStatePrefix(reader)
	if err != nil {
		return AssetMintState{}, err
	}
	if kind != AssetAccountKindMint {
		return AssetMintState{}, fmt.Errorf("asset: account is not mint")
	}
	assetKind, err := reader.ReadUint8()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode kind: %w", err)
	}
	decimals, err := reader.ReadUint8()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode decimals: %w", err)
	}
	authority, err := readAssetPublicKey(reader, "authority")
	if err != nil {
		return AssetMintState{}, err
	}
	supply, err := reader.ReadUint64()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode supply: %w", err)
	}
	maxSupply, err := reader.ReadUint64()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode max supply: %w", err)
	}
	name, err := reader.ReadString()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode name: %w", err)
	}
	symbol, err := reader.ReadString()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode symbol: %w", err)
	}
	uri, err := reader.ReadString()
	if err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode uri: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return AssetMintState{}, fmt.Errorf("asset: decode mint eof: %w", err)
	}
	state := AssetMintState{
		Version:   version,
		Kind:      AssetKind(assetKind),
		Decimals:  decimals,
		Authority: authority,
		Supply:    supply,
		MaxSupply: maxSupply,
		Name:      name,
		Symbol:    symbol,
		URI:       uri,
	}
	return state, state.Validate()
}

// MarshalBinary 序列化余额状态 + owner 作为合约授权来源。
func (state AssetBalanceState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxAssetStateBytes)
	writer.WriteUint8(uint8(AssetAccountKindBalance))
	writer.WriteUint16(state.Version)
	writer.WriteFixedBytes(state.Mint[:])
	writer.WriteFixedBytes(state.Owner[:])
	writer.WriteUint64(state.Amount)
	return writer.Bytes(), nil
}

// Validate 校验余额状态 + 防止空 mint 或空 owner 进入资产账本。
func (state AssetBalanceState) Validate() error {
	if state.Version != assetStateVersion {
		return fmt.Errorf("asset: unsupported balance version %d", state.Version)
	}
	if state.Mint.IsZero() {
		return fmt.Errorf("asset: balance mint is empty")
	}
	if state.Owner.IsZero() {
		return fmt.Errorf("asset: balance owner is empty")
	}
	return nil
}

// UnmarshalAssetBalanceStateBinary 反序列化余额状态 + 用于合约校验余额账户。
func UnmarshalAssetBalanceStateBinary(data []byte) (AssetBalanceState, error) {
	reader := borsh.NewReader(data, maxAssetStateBytes)
	kind, version, err := readAssetStatePrefix(reader)
	if err != nil {
		return AssetBalanceState{}, err
	}
	if kind != AssetAccountKindBalance {
		return AssetBalanceState{}, fmt.Errorf("asset: account is not balance")
	}
	mint, err := readAssetPublicKey(reader, "balance mint")
	if err != nil {
		return AssetBalanceState{}, err
	}
	owner, err := readAssetPublicKey(reader, "balance owner")
	if err != nil {
		return AssetBalanceState{}, err
	}
	amount, err := reader.ReadUint64()
	if err != nil {
		return AssetBalanceState{}, fmt.Errorf("asset: decode balance amount: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return AssetBalanceState{}, fmt.Errorf("asset: decode balance eof: %w", err)
	}
	state := AssetBalanceState{Version: version, Mint: mint, Owner: owner, Amount: amount}
	return state, state.Validate()
}

// MarshalBinary 序列化授权状态 + transfer_from 扣减该账户额度。
func (state AssetAllowanceState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxAssetStateBytes)
	writer.WriteUint8(uint8(AssetAccountKindAllowance))
	writer.WriteUint16(state.Version)
	writer.WriteFixedBytes(state.Source[:])
	writer.WriteFixedBytes(state.Mint[:])
	writer.WriteFixedBytes(state.Owner[:])
	writer.WriteFixedBytes(state.Delegate[:])
	writer.WriteUint64(state.Amount)
	return writer.Bytes(), nil
}

// Validate 校验授权状态 + 绑定 source、owner 和 delegate 防止混用。
func (state AssetAllowanceState) Validate() error {
	if state.Version != assetStateVersion {
		return fmt.Errorf("asset: unsupported allowance version %d", state.Version)
	}
	if state.Source.IsZero() || state.Mint.IsZero() || state.Owner.IsZero() || state.Delegate.IsZero() {
		return fmt.Errorf("asset: allowance contains empty address")
	}
	return nil
}

// UnmarshalAssetAllowanceStateBinary 反序列化授权状态 + 用于授权转账校验。
func UnmarshalAssetAllowanceStateBinary(data []byte) (AssetAllowanceState, error) {
	reader := borsh.NewReader(data, maxAssetStateBytes)
	kind, version, err := readAssetStatePrefix(reader)
	if err != nil {
		return AssetAllowanceState{}, err
	}
	if kind != AssetAccountKindAllowance {
		return AssetAllowanceState{}, fmt.Errorf("asset: account is not allowance")
	}
	source, err := readAssetPublicKey(reader, "allowance source")
	if err != nil {
		return AssetAllowanceState{}, err
	}
	mint, err := readAssetPublicKey(reader, "allowance mint")
	if err != nil {
		return AssetAllowanceState{}, err
	}
	owner, err := readAssetPublicKey(reader, "allowance owner")
	if err != nil {
		return AssetAllowanceState{}, err
	}
	delegate, err := readAssetPublicKey(reader, "allowance delegate")
	if err != nil {
		return AssetAllowanceState{}, err
	}
	amount, err := reader.ReadUint64()
	if err != nil {
		return AssetAllowanceState{}, fmt.Errorf("asset: decode allowance amount: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return AssetAllowanceState{}, fmt.Errorf("asset: decode allowance eof: %w", err)
	}
	state := AssetAllowanceState{Version: version, Source: source, Mint: mint, Owner: owner, Delegate: delegate, Amount: amount}
	return state, state.Validate()
}

// ERC20LikeContractProgramData reproduces archived bytes for read-only identity checks.
// These bytes cannot pass EVM1 deployment or execution.
func ERC20LikeContractProgramData() ([]byte, error) {
	return assetContractProgramData()
}

// NFTContractProgramData reproduces the archived asset program identity only.
func NFTContractProgramData() ([]byte, error) {
	return assetContractProgramData()
}

func assetContractProgramData() ([]byte, error) {
	dispatchInstruction, err := ovm.BuildRegisterInstruction(ovm.RegOpSyscall, 0, 0, 0, uint64(ovm.SyscallAssetExecute))
	if err != nil {
		return nil, err
	}
	code, err := ovm.BuildRegisterProgramCode(dispatchInstruction)
	if err != nil {
		return nil, err
	}
	return ovm.EncodeGovernedRegisterBytecode(code, nil, ovm.ProgramManifest{
		ComputeUnitLimit: ovm.DefaultComputeUnitLimit,
		RequiredSyscalls: []ovm.SyscallID{ovm.SyscallAssetExecute},
	})
}

func readAssetStatePrefix(reader *borsh.Reader) (AssetAccountKind, uint16, error) {
	accountKind, err := reader.ReadUint8()
	if err != nil {
		return 0, 0, fmt.Errorf("asset: decode account kind: %w", err)
	}
	version, err := reader.ReadUint16()
	if err != nil {
		return 0, 0, fmt.Errorf("asset: decode version: %w", err)
	}
	if version != assetStateVersion {
		return 0, 0, fmt.Errorf("asset: unsupported state version %d", version)
	}
	return AssetAccountKind(accountKind), version, nil
}

func readAssetPublicKey(reader *borsh.Reader, field string) (structure.PublicKey, error) {
	value, err := reader.ReadFixedBytes(structure.PublicKeySize)
	if err != nil {
		return structure.PublicKey{}, fmt.Errorf("asset: decode %s: %w", field, err)
	}
	publicKey, err := structure.NewPublicKey(value)
	if err != nil {
		return structure.PublicKey{}, fmt.Errorf("asset: decode %s: %w", field, err)
	}
	return publicKey, nil
}
