package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"math/big"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/blockchain"
	"superfast-node/contracts/templates"
	"superfast-node/rpc"
	"superfast-node/structure"
	"superfast-node/vm"
)

type stageContractTransaction struct {
	ReceiptVerified      bool   `json:"receipt_verified"`
	EventCount           int    `json:"event_count"`
	ExecutionReceiptHash string `json:"execution_receipt_hash"`
	Label                string `json:"label"`
	Signature            string `json:"signature"`
	AllFourFinalized     bool   `json:"all_four_finalized"`
	Height               uint64 `json:"height"`
	Slot                 uint64 `json:"slot"`
	Blockhash            string `json:"blockhash"`
	FeeLamports          uint64 `json:"fee_lamports"`
	StateRoot            string `json:"state_root"`
	ReceiptRoot          string `json:"receipt_root"`
	TxRoot               string `json:"tx_root"`
}
type stageContractDeployment struct {
	Template                string `json:"template"`
	Address                 string `json:"address"`
	Index                   uint64 `json:"factory_index"`
	Signature               string `json:"signature"`
	CodeVerifiedOnFourNodes bool   `json:"code_verified_on_four_nodes"`
}
type stageContractsReport struct {
	ChainID        string                     `json:"chain_id"`
	Program        string                     `json:"program"`
	Realm          string                     `json:"realm"`
	Factory        string                     `json:"factory"`
	StartedAt      string                     `json:"started_at"`
	ElapsedSeconds float64                    `json:"elapsed_seconds"`
	Complete       bool                       `json:"complete"`
	Error          string                     `json:"error,omitempty"`
	FundingSource  string                     `json:"funding_source"`
	Features       map[string]bool            `json:"features"`
	Deployments    []stageContractDeployment  `json:"deployments"`
	Transactions   []stageContractTransaction `json:"transactions"`
	ERC20          *stageERC20Result          `json:"erc20,omitempty"`
}
type stageContractRun struct {
	plan           plan
	actors         []structure.SuperfastKeyPair
	program, realm structure.SuperfastKeyPair
	factory        common.Address
	entries        map[string]templates.Template
	abis           map[string]abi.ABI
	report         stageContractsReport
}

// contracts only uses the four loopback endpoints and disposable users from an
// existing stage plan. Process lifecycle and the original treasury are absent.
func contracts(root string) error {
	return runStageContracts(root, "contracts-report.json", func(r *stageContractRun, now uint64) error {
		if err := r.exerciseBusinessTemplates(now); err != nil {
			return err
		}
		return r.exerciseAirdrop(now)
	})
}

func erc20(root string) error {
	return runStageContracts(root, "erc20-report.json", (*stageContractRun).exerciseERC20)
}

func runStageContracts(root, reportName string, exercise func(*stageContractRun, uint64) error) (returnErr error) {
	p, err := load(root)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(p.ChainID, "superfast-stage-") || len(p.Nodes) != 4 || len(p.Users) < 3 || len(p.UserSeeds) != len(p.Users) {
		return fmt.Errorf("contracts: four stage nodes and at least three temporary users are required")
	}
	seenRPC, seenPeer, seenIndex := map[string]bool{}, map[string]bool{}, map[int]bool{}
	var chainIdentity, genesisHash string
	for _, node := range p.Nodes {
		u, e := url.Parse(node.RPC)
		if e != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.Port() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			return fmt.Errorf("contracts: manifest RPC must be an explicit http://127.0.0.1 port")
		}
		if node.Index < 1 || node.Index > 4 || node.PeerID == "" || seenRPC[node.RPC] || seenPeer[node.PeerID] || seenIndex[node.Index] {
			return fmt.Errorf("contracts: four distinct prepared node identities and endpoints are required")
		}
		seenRPC[node.RPC], seenPeer[node.PeerID], seenIndex[node.Index] = true, true, true
		var status struct {
			ChainID       string `json:"chain_id"`
			PeerID        string `json:"peer_id"`
			ChainIdentity string `json:"chain_identity_hash"`
			GenesisHash   string `json:"genesis_hash"`
		}
		if e = request(node.RPC, "getNodeStatus", []any{}, &status); e != nil {
			return e
		}
		if status.ChainID != p.ChainID || status.PeerID != node.PeerID || status.ChainIdentity == "" || status.GenesisHash == "" || chainIdentity != "" && (chainIdentity != status.ChainIdentity || genesisHash != status.GenesisHash) {
			return fmt.Errorf("contracts: node%d has a different stage chain", node.Index)
		}
		chainIdentity, genesisHash = status.ChainIdentity, status.GenesisHash
	}
	r := &stageContractRun{plan: p, entries: map[string]templates.Template{}, abis: map[string]abi.ABI{}}
	started := time.Now()
	r.report = stageContractsReport{ChainID: p.ChainID, StartedAt: started.UTC().Format(time.RFC3339), FundingSource: "temporary stage users preallocated from the operations budget; official community/airdrop escrows remain locked", Features: map[string]bool{}}
	defer func() {
		r.report.ElapsedSeconds = time.Since(started).Seconds()
		if returnErr != nil {
			r.report.Error = returnErr.Error()
		}
		if e := save(filepath.Join(root, reportName), r.report, 0644); returnErr == nil && e != nil {
			returnErr = e
		}
	}()
	for i, seed := range p.UserSeeds {
		key, e := pair(seed)
		if e != nil {
			return e
		}
		if key.PublicKey.String() != p.Users[i] || key.PublicKey.String() == structure.StageGenesisTreasuryPublicKeyBase58 {
			return fmt.Errorf("contracts: temporary user identity does not match its public manifest")
		}
		r.actors = append(r.actors, key)
	}
	manifest, err := templates.Load()
	if err != nil {
		return err
	}
	for _, entry := range manifest.Templates {
		parsed, e := abi.JSON(bytes.NewReader(entry.ABI))
		if e != nil {
			return e
		}
		r.entries[entry.ID], r.abis[entry.ID] = entry, parsed
	}
	for _, id := range []string{"factory", "token", "nft", "fundraiser", "stablecoin", "rwa_share", "rwa_nft", "reward", "market", "native_airdrop", "native_vesting"} {
		if _, ok := r.entries[id]; !ok {
			return fmt.Errorf("contracts: missing pinned artifact %s", id)
		}
	}
	newKey := func() (structure.SuperfastKeyPair, error) {
		s, e := randomSeed()
		if e != nil {
			return structure.SuperfastKeyPair{}, e
		}
		return pair(s)
	}
	r.program, err = newKey()
	if err != nil {
		return err
	}
	r.realm, err = newKey()
	if err != nil {
		return err
	}
	r.report.Program, r.report.Realm = r.program.PublicKey.String(), r.realm.PublicKey.String()
	creation, err := hex.DecodeString(strings.TrimPrefix(r.entries["factory"].CreationBytecode, "0x"))
	if err != nil {
		return err
	}
	envelope, err := vm.EncodeEVMBytecode(creation, vm.Address(r.actors[0].PublicKey))
	if err != nil {
		return err
	}
	if _, err = r.submit("deploy EVM1 factory program", func(hash structure.Hash) (structure.Transaction, error) {
		return blockchain.NewDeployContractTransaction(r.actors[0], r.program, envelope, 0, hash)
	}); err != nil {
		return err
	}
	if _, err = r.submit("allocate 128KiB factory realm", func(hash structure.Hash) (structure.Transaction, error) {
		return blockchain.NewCreateContractAccountTransaction(r.actors[0], r.realm, r.program.PublicKey, 128*1024, 0, hash)
	}); err != nil {
		return err
	}
	if _, err = r.invoke("initialize EVM factory", 0, structure.EVMInstruction{Operation: structure.EVMOperationCreate}); err != nil {
		return err
	}
	var realm rpc.EVMRealmResult
	for _, node := range p.Nodes {
		var info rpc.EVMRealmResult
		if err = request(node.RPC, rpc.MethodGetEVMRealm, []any{rpc.EVMRealmRequest{Program: r.report.Program, State: r.report.Realm}}, &info); err != nil {
			return err
		}
		if !info.Initialized || info.Commitment != "finalized" || info.Program != r.report.Program || info.State != r.report.Realm || !common.IsHexAddress(info.Root) || info.ChainID != "0x"+vm.EVMChainID(p.ChainID, vm.Address(r.program.PublicKey), vm.Address(r.realm.PublicKey)).Text(16) {
			return fmt.Errorf("contracts: invalid finalized realm identity")
		}
		if realm.Root != "" && realm.Root != info.Root {
			return fmt.Errorf("contracts: factory root differs across nodes")
		}
		realm = info
	}
	r.factory = common.HexToAddress(realm.Root)
	r.report.Factory = r.factory.Hex()
	if err = r.verifyCode("factory", r.factory); err != nil {
		return err
	}
	if err = exercise(r, uint64(realm.TimestampUnix)); err != nil {
		return err
	}
	r.report.Complete = true
	fmt.Printf("%d real contract transactions and %d child deployments finalized on all four stage nodes\n", len(r.report.Transactions), len(r.report.Deployments))
	return nil
}

func (r *stageContractRun) submit(label string, build func(structure.Hash) (structure.Transaction, error)) (stageContractTransaction, error) {
	var head latest
	if err := request(r.plan.Nodes[0].RPC, "getLatestBlockhash", []any{}, &head); err != nil {
		return stageContractTransaction{}, err
	}
	hash, err := structure.HashFromBase58(head.Blockhash)
	if err != nil {
		return stageContractTransaction{}, err
	}
	tx, err := build(hash)
	if err != nil {
		return stageContractTransaction{}, fmt.Errorf("contracts %s: %w", label, err)
	}
	wire, err := tx.MarshalBinary()
	if err != nil {
		return stageContractTransaction{}, err
	}
	id, err := tx.TxIDString()
	if err != nil {
		return stageContractTransaction{}, err
	}
	record := stageContractTransaction{Label: label, Signature: id}
	r.report.Transactions = append(r.report.Transactions, record)
	index := len(r.report.Transactions) - 1
	var accepted string
	if err = request(r.plan.Nodes[0].RPC, "sendTransaction", []any{base64.StdEncoding.EncodeToString(wire)}, &accepted); err != nil {
		return record, fmt.Errorf("contracts %s submit: %w", label, err)
	}
	if accepted != id {
		return record, fmt.Errorf("contracts: transaction signature mismatch")
	}
	deadline := time.Now().Add(2 * time.Minute)
	for _, node := range r.plan.Nodes {
		for {
			var detail rpc.TransactionDetailResult
			if err = request(node.RPC, "getTransaction", []any{id}, &detail); err != nil {
				return record, err
			}
			if detail.Error != "" || detail.Status == "failed" {
				return record, fmt.Errorf("contracts %s rejected on node%d: %s %s", label, node.Index, detail.Status, detail.Error)
			}
			if detail.Finalized {
				// Verify exact submitted bytes, canonical block inclusion and the full
				// execution receipt, including event domain/data and its Merkle proof.
				if !detail.Found || detail.Location != "block" || detail.Signature != id || (detail.Status != "confirmed" && detail.Status != "finalized") || detail.Blockhash == "" || detail.BlockHeight == 0 || detail.Slot == 0 {
					return record, fmt.Errorf("contracts %s has no authenticated successful receipt", label)
				}
				committedWire, e := base64.StdEncoding.DecodeString(detail.TransactionBase64)
				if e != nil || !bytes.Equal(committedWire, wire) {
					return record, fmt.Errorf("contracts: finalized signed transaction bytes differ from the submitted transaction")
				}
				var block rpc.BlockResult
				if err = request(node.RPC, "getBlock", []any{detail.Slot}, &block); err != nil {
					return record, err
				}
				included := 0
				for _, entry := range block.Transactions {
					if signature, ok := entry.(string); ok && signature == id {
						included++
					}
				}
				if included != 1 || block.Blockhash != detail.Blockhash || block.Height != detail.BlockHeight || block.Slot != detail.Slot || block.StateRoot == "" || block.ReceiptRoot == "" || block.TxRoot == "" {
					return record, fmt.Errorf("contracts: finalized canonical block does not authenticate transaction inclusion")
				}
				root, err := structure.HashFromBase58(block.ReceiptRoot)
				if err != nil {
					return record, err
				}
				authenticated, err := rpc.VerifyExecutionReceipt(detail.ExecutionReceipt, root, id, r.plan.ChainID)
				if err != nil {
					return record, fmt.Errorf("contracts: invalid historical execution receipt: %w", err)
				}
				if !detail.ExecutionStatusAvailable || authenticated.FeeLamports != detail.FeeLamports {
					return record, fmt.Errorf("contracts: unavailable or inconsistent execution receipt")
				}
				for _, event := range authenticated.EVMEvents {
					if event.Program != r.program.PublicKey || event.Realm != r.realm.PublicKey {
						return record, fmt.Errorf("contracts: cross-realm event leak")
					}
				}
				if record.ExecutionReceiptHash != "" && (record.ExecutionReceiptHash != detail.ExecutionReceipt.Hash || record.EventCount != len(authenticated.EVMEvents)) {
					return record, fmt.Errorf("contracts: four-node authenticated event mismatch")
				}
				record.ReceiptVerified = true
				record.EventCount = len(authenticated.EVMEvents)
				record.ExecutionReceiptHash = detail.ExecutionReceipt.Hash
				if record.Blockhash != "" && (record.Blockhash != detail.Blockhash || record.Height != detail.BlockHeight || record.FeeLamports != detail.FeeLamports) {
					return record, fmt.Errorf("contracts: four-node transaction receipt mismatch")
				}
				if record.StateRoot != "" && (record.StateRoot != block.StateRoot || record.ReceiptRoot != block.ReceiptRoot || record.TxRoot != block.TxRoot) {
					return record, fmt.Errorf("contracts: four-node finalized state, receipt or transaction root mismatch")
				}
				record.Blockhash, record.Height, record.Slot, record.FeeLamports = detail.Blockhash, detail.BlockHeight, detail.Slot, detail.FeeLamports
				record.StateRoot, record.ReceiptRoot, record.TxRoot = block.StateRoot, block.ReceiptRoot, block.TxRoot
				break
			}
			if time.Now().After(deadline) {
				return record, fmt.Errorf("contracts %s not finalized on node%d", label, node.Index)
			}
			time.Sleep(50 * time.Millisecond)
		}
	}
	record.AllFourFinalized = true
	r.report.Transactions[index] = record
	fmt.Printf("contract step finalized: %s (%s)\n", label, id)
	return record, nil
}

func (r *stageContractRun) invoke(label string, actor int, instruction structure.EVMInstruction) (stageContractTransaction, error) {
	instruction.GasLimit = 1_400_000
	data, err := instruction.MarshalBinary()
	if err != nil {
		return stageContractTransaction{}, err
	}
	return r.submit(label, func(hash structure.Hash) (structure.Transaction, error) {
		return blockchain.NewInvokeContractTransaction(r.actors[actor], r.program.PublicKey, []structure.AccountMeta{{PublicKey: r.realm.PublicKey, IsWritable: true}, {PublicKey: r.actors[actor].PublicKey, IsSigner: true, IsWritable: true}}, data, nil, hash)
	})
}
func (r *stageContractRun) call(actor int, id string, target common.Address, method string, value uint64, args ...any) (stageContractTransaction, error) {
	data, err := r.abis[id].Pack(method, args...)
	if err != nil {
		return stageContractTransaction{}, fmt.Errorf("contracts %s.%s ABI: %w", id, method, err)
	}
	return r.invoke(id+"."+method, actor, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(target), ValueLamports: value, Data: data})
}
func (r *stageContractRun) view(id string, target common.Address, method string, args ...any) ([]any, error) {
	data, err := r.abis[id].Pack(method, args...)
	if err != nil {
		return nil, err
	}
	var output []byte
	for i, node := range r.plan.Nodes {
		var result rpc.EVMCallResult
		err = request(node.RPC, rpc.MethodCallEVM, []any{rpc.EVMCallRequest{Program: r.report.Program, State: r.report.Realm, To: target.Hex(), DataHex: "0x" + hex.EncodeToString(data), Caller: r.actors[0].PublicKey.String(), GasLimit: 1_400_000}}, &result)
		if err != nil {
			return nil, fmt.Errorf("contracts %s.%s finalized query: %w", id, method, err)
		}
		decoded, e := hex.DecodeString(strings.TrimPrefix(result.ReturnDataHex, "0x"))
		if e != nil {
			return nil, e
		}
		if result.Commitment != "finalized" || i > 0 && !bytes.Equal(decoded, output) {
			return nil, fmt.Errorf("contracts: four-node finalized query mismatch for %s.%s", id, method)
		}
		output = decoded
	}
	return r.abis[id].Unpack(method, output)
}
func (r *stageContractRun) number(id string, target common.Address, method string, args ...any) (*big.Int, error) {
	values, err := r.view(id, target, method, args...)
	if err != nil {
		return nil, err
	}
	if len(values) != 1 {
		return nil, fmt.Errorf("contracts: unexpected integer result")
	}
	n, ok := values[0].(*big.Int)
	if !ok {
		return nil, fmt.Errorf("contracts: unexpected ABI integer type")
	}
	return n, nil
}
func (r *stageContractRun) expectNumber(id string, target common.Address, method string, want int64, args ...any) error {
	n, err := r.number(id, target, method, args...)
	if err != nil {
		return err
	}
	if n.Cmp(big.NewInt(want)) != 0 {
		return fmt.Errorf("contracts %s.%s=%s want %d", id, method, n, want)
	}
	return nil
}

type stageFactoryDeployment struct {
	Deployed common.Address
	Creator  common.Address
	Kind     [32]byte
	CodeHash [32]byte
}

func (r *stageContractRun) deploy(id string, value uint64, expected common.Address, args ...any) (common.Address, error) {
	count, err := r.number("factory", r.factory, "deploymentCount")
	if err != nil {
		return common.Address{}, err
	}
	if !count.IsUint64() {
		return common.Address{}, fmt.Errorf("contracts: factory index overflow")
	}
	entry := r.entries[id]
	code, err := hex.DecodeString(strings.TrimPrefix(entry.CreationBytecode, "0x"))
	if err != nil {
		return common.Address{}, err
	}
	constructor, err := r.abis[id].Pack("", args...)
	if err != nil {
		return common.Address{}, fmt.Errorf("contracts %s constructor: %w", id, err)
	}
	initcode := append(code, constructor...)
	kind := [32]byte(common.HexToHash(entry.Kind))
	method := "deployTemplate"
	factoryArgs := []any{kind, initcode}
	if expected != (common.Address{}) {
		method = "deployTemplateAt"
		factoryArgs = append(factoryArgs, expected)
	}
	tx, err := r.call(0, "factory", r.factory, method, value, factoryArgs...)
	if err != nil {
		return common.Address{}, err
	}
	values, err := r.view("factory", r.factory, "deploymentAt", count)
	if err != nil {
		return common.Address{}, err
	}
	if len(values) != 1 {
		return common.Address{}, fmt.Errorf("contracts: factory registry result missing")
	}
	actual := abi.ConvertType(values[0], new(stageFactoryDeployment)).(*stageFactoryDeployment)
	if actual.Deployed == (common.Address{}) || actual.Creator != vm.EVMCallerAddress(vm.Address(r.actors[0].PublicKey)) || actual.Kind != kind || actual.CodeHash != [32]byte(crypto.Keccak256Hash(initcode)) || expected != (common.Address{}) && actual.Deployed != expected {
		return common.Address{}, fmt.Errorf("contracts: actual deployment registry does not match signed creation request")
	}
	if err = r.verifyCode(id, actual.Deployed); err != nil {
		return common.Address{}, err
	}
	r.report.Deployments = append(r.report.Deployments, stageContractDeployment{Template: id, Address: actual.Deployed.Hex(), Index: count.Uint64(), Signature: tx.Signature, CodeVerifiedOnFourNodes: true})
	return actual.Deployed, nil
}

func (r *stageContractRun) verifyCode(id string, target common.Address) error {
	entry := r.entries[id]
	expected := common.FromHex(entry.RuntimeBytecode)
	for _, node := range r.plan.Nodes {
		var result rpc.EVMCodeResult
		if err := request(node.RPC, rpc.MethodGetEVMCode, []any{rpc.EVMCodeRequest{Program: r.report.Program, State: r.report.Realm, To: target.Hex()}}, &result); err != nil {
			return err
		}
		actual, err := hex.DecodeString(strings.TrimPrefix(result.CodeHex, "0x"))
		if err != nil {
			return err
		}
		if result.Commitment != "finalized" || len(actual) != len(expected) {
			return fmt.Errorf("contracts: %s runtime bytecode length or commitment mismatch", id)
		}
		for _, reference := range entry.ImmutableReferences {
			if reference.Start < 0 || reference.Length <= 0 || reference.Start > len(actual)-reference.Length {
				return fmt.Errorf("contracts: malformed pinned immutable range")
			}
			copy(actual[reference.Start:reference.Start+reference.Length], expected[reference.Start:reference.Start+reference.Length])
		}
		if !bytes.Equal(actual, expected) {
			return fmt.Errorf("contracts: %s runtime does not match the pinned artifact", id)
		}
	}
	return nil
}

func (r *stageContractRun) exerciseBusinessTemplates(now uint64) error {
	owner, recipient, beneficiary := vm.EVMCallerAddress(vm.Address(r.actors[0].PublicKey)), vm.EVMCallerAddress(vm.Address(r.actors[1].PublicKey)), vm.EVMCallerAddress(vm.Address(r.actors[2].PublicKey))
	zero := common.Address{}
	token, err := r.deploy("token", 0, zero, "Stage Token", "STG", uint8(9), big.NewInt(10000), big.NewInt(1000), owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "token", token, "transfer", 0, recipient, big.NewInt(100)); err != nil {
		return err
	}
	if err = r.expectNumber("token", token, "balanceOf", 100, recipient); err != nil {
		return err
	}
	if err = r.expectNumber("token", token, "totalSupply", 1000); err != nil {
		return err
	}
	r.report.Features["token_transfer"] = true
	nft, err := r.deploy("nft", 0, zero, "Stage NFT", "SNFT", big.NewInt(100), owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "nft", nft, "mint", 0, owner, big.NewInt(1), "ipfs://stage-acceptance"); err != nil {
		return err
	}
	if _, err = r.call(0, "nft", nft, "transferFrom", 0, owner, recipient, big.NewInt(1)); err != nil {
		return err
	}
	values, err := r.view("nft", nft, "ownerOf", big.NewInt(1))
	if err != nil {
		return err
	}
	if len(values) != 1 || values[0].(common.Address) != recipient {
		return fmt.Errorf("contracts: NFT owner transfer mismatch")
	}
	r.report.Features["nft_transfer"] = true
	fundraiser, err := r.deploy("fundraiser", 0, zero, "Stage Donation", beneficiary, big.NewInt(0), uint64(0), true, owner)
	if err != nil {
		return err
	}
	before, err := r.evmBalance(beneficiary)
	if err != nil {
		return err
	}
	if _, err = r.call(1, "fundraiser", fundraiser, "contribute", 10000); err != nil {
		return err
	}
	after, err := r.evmBalance(beneficiary)
	if err != nil {
		return err
	}
	if new(big.Int).Sub(after, before).Cmp(stageWei(10000)) != 0 {
		return fmt.Errorf("contracts: fundraiser payment did not reach its beneficiary")
	}
	r.report.Features["fundraiser_donation_payment"] = true
	stable, err := r.deploy("stablecoin", 0, zero, "Stage Stable", "SUSD", uint8(6), big.NewInt(10000), owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "stablecoin", stable, "setDeclaredReserve", 0, big.NewInt(1000)); err != nil {
		return err
	}
	if _, err = r.call(0, "stablecoin", stable, "issue", 0, owner, big.NewInt(100), [32]byte(crypto.Keccak256Hash([]byte("stage issuance")))); err != nil {
		return err
	}
	if _, err = r.call(0, "stablecoin", stable, "transfer", 0, recipient, big.NewInt(10)); err != nil {
		return err
	}
	if err = r.expectNumber("stablecoin", stable, "balanceOf", 10, recipient); err != nil {
		return err
	}
	r.report.Features["stablecoin_declared_reserve_issue_transfer"] = true
	document, identity := [32]byte(crypto.Keccak256Hash([]byte("stage public document"))), [32]byte(crypto.Keccak256Hash([]byte("stage temporary compliance identity")))
	share, err := r.deploy("rwa_share", 0, zero, "Stage Shares", "SSH", big.NewInt(1000), document, owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_share", share, "mint", 0, owner, big.NewInt(100)); err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_share", share, "setAccount", 0, recipient, true, false, identity); err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_share", share, "transfer", 0, recipient, big.NewInt(10)); err != nil {
		return err
	}
	if err = r.expectNumber("rwa_share", share, "balanceOf", 10, recipient); err != nil {
		return err
	}
	r.report.Features["rwa_share_approved_transfer"] = true
	rwaNFT, err := r.deploy("rwa_nft", 0, zero, "Stage Property", "SRWA", big.NewInt(100), document, owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_nft", rwaNFT, "mint", 0, owner, big.NewInt(1), "ipfs://stage-deed"); err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_nft", rwaNFT, "setAccount", 0, recipient, true, false, identity); err != nil {
		return err
	}
	if _, err = r.call(0, "rwa_nft", rwaNFT, "transferFrom", 0, owner, recipient, big.NewInt(1)); err != nil {
		return err
	}
	values, err = r.view("rwa_nft", rwaNFT, "ownerOf", big.NewInt(1))
	if err != nil {
		return err
	}
	if len(values) != 1 || values[0].(common.Address) != recipient {
		return fmt.Errorf("contracts: RWA NFT owner mismatch")
	}
	r.report.Features["rwa_nft_approved_transfer"] = true
	reward, err := r.deploy("reward", 0, zero, "Stage Reward", "SRWD", uint8(6), big.NewInt(1000), big.NewInt(10), big.NewInt(20), owner, owner)
	if err != nil {
		return err
	}
	day := now / 86400
	if _, err = r.call(0, "reward", reward, "grant", 0, recipient, day, uint8(1), now+7200); err != nil {
		return err
	}
	if _, err = r.call(1, "reward", reward, "claim", 0, day, uint8(1)); err != nil {
		return err
	}
	if err = r.expectNumber("reward", reward, "balanceOf", 10, recipient); err != nil {
		return err
	}
	r.report.Features["reward_authorized_claim"] = true
	market, err := r.deploy("market", 0, zero, owner)
	if err != nil {
		return err
	}
	if _, err = r.call(0, "token", token, "approve", 0, market, big.NewInt(10)); err != nil {
		return err
	}
	if _, err = r.call(0, "market", market, "createOrder", 0, token, big.NewInt(10), stageWei(10000)); err != nil {
		return err
	}
	before, err = r.evmBalance(owner)
	if err != nil {
		return err
	}
	if _, err = r.call(1, "market", market, "buy", 10000, big.NewInt(0)); err != nil {
		return err
	}
	if err = r.expectNumber("token", token, "balanceOf", 110, recipient); err != nil {
		return err
	}
	after, err = r.evmBalance(owner)
	if err != nil {
		return err
	}
	if new(big.Int).Sub(after, before).Cmp(stageWei(10000)) != 0 {
		return fmt.Errorf("contracts: market seller payment mismatch")
	}
	order, err := r.view("market", market, "orders", big.NewInt(0))
	if err != nil {
		return err
	}
	if len(order) != 6 || order[5].(uint8) != 2 || order[2].(common.Address) != recipient {
		return fmt.Errorf("contracts: market atomic order receipt mismatch")
	}
	r.report.Features["market_atomic_token_and_native_payment"] = true
	if now < 60 {
		return fmt.Errorf("contracts: invalid finalized chain clock")
	}
	vesting, err := r.deploy("native_vesting", 1000, zero, beneficiary, now-60, uint64(0), uint64(1))
	if err != nil {
		return err
	}
	if _, err = r.call(0, "native_vesting", vesting, "release", 0); err != nil {
		return err
	}
	if err = r.expectNumber("native_vesting", vesting, "released", 1_000_000_000_000); err != nil {
		return err
	}
	r.report.Features["native_vesting_matured_test_schedule_only"] = true
	return nil
}

func stageWei(lamports uint64) *big.Int {
	return new(big.Int).Mul(new(big.Int).SetUint64(lamports), big.NewInt(1_000_000_000))
}

func (r *stageContractRun) evmBalance(target common.Address) (*big.Int, error) {
	var expected *big.Int
	for _, node := range r.plan.Nodes {
		var result rpc.EVMCodeResult
		if err := request(node.RPC, rpc.MethodGetEVMCode, []any{rpc.EVMCodeRequest{Program: r.report.Program, State: r.report.Realm, To: target.Hex()}}, &result); err != nil {
			return nil, err
		}
		balance, ok := new(big.Int).SetString(result.BalanceWei, 10)
		if !ok || balance.Sign() < 0 {
			return nil, fmt.Errorf("contracts: invalid backed EVM balance")
		}
		if expected != nil && expected.Cmp(balance) != 0 {
			return nil, fmt.Errorf("contracts: four-node backed EVM balance mismatch")
		}
		expected = balance
	}
	return expected, nil
}
func (r *stageContractRun) nativeBalance(actor int) (uint64, error) {
	var expected uint64
	for i, node := range r.plan.Nodes {
		var result rpc.BalanceResult
		if err := request(node.RPC, "getBalance", []any{r.actors[actor].PublicKey.String()}, &result); err != nil {
			return 0, err
		}
		if i > 0 && expected != result.Value {
			return 0, fmt.Errorf("contracts: four-node native balance mismatch")
		}
		expected = result.Value
	}
	return expected, nil
}

func (r *stageContractRun) exerciseAirdrop(now uint64) error {
	count, err := r.number("factory", r.factory, "deploymentCount")
	if err != nil {
		return err
	}
	if !count.IsUint64() || count.Uint64() == ^uint64(0) {
		return fmt.Errorf("contracts: factory index overflow")
	}
	// This expected address is only a fail-closed CREATE guard. The successful
	// target is read from deploymentAt and independently checked on four nodes.
	expected := crypto.CreateAddress(r.factory, count.Uint64()+1)
	const amountLamports = uint64(100000)
	amount := stageWei(amountLamports)
	expiry := now + 7200
	recipient := vm.EVMCallerAddress(vm.Address(r.actors[1].PublicKey))
	owner := vm.EVMCallerAddress(vm.Address(r.actors[0].PublicKey))
	campaign := crypto.Keccak256Hash([]byte("superfast.stage.native-airdrop.v1"), r.program.PublicKey[:], r.realm.PublicKey[:])
	data := append([]byte(nil), crypto.Keccak256([]byte("superfast.native.airdrop.leaf.v1"))...)
	for _, word := range [][]byte{vm.EVMChainID(r.plan.ChainID, vm.Address(r.program.PublicKey), vm.Address(r.realm.PublicKey)).Bytes(), expected.Bytes(), campaign[:], big.NewInt(0).Bytes(), recipient.Bytes(), amount.Bytes(), new(big.Int).SetUint64(expiry).Bytes()} {
		data = append(data, common.LeftPadBytes(word, 32)...)
	}
	leaf := crypto.Keccak256Hash(crypto.Keccak256(data))
	airdrop, err := r.deploy("native_airdrop", amountLamports, expected, [32]byte(leaf), [32]byte(campaign), amount, expiry, owner)
	if err != nil {
		return err
	}
	leafValues, err := r.view("native_airdrop", airdrop, "leafHash", big.NewInt(0), recipient, amount)
	if err != nil {
		return err
	}
	if len(leafValues) != 1 || leafValues[0].([32]byte) != [32]byte(leaf) {
		return fmt.Errorf("contracts: chain/contract/campaign/recipient leaf domain mismatch")
	}
	evmBefore, err := r.evmBalance(recipient)
	if err != nil {
		return err
	}
	if _, err = r.call(1, "native_airdrop", airdrop, "claim", 0, big.NewInt(0), recipient, amount, [][32]byte{}); err != nil {
		return err
	}
	claimed, err := r.view("native_airdrop", airdrop, "isClaimed", big.NewInt(0))
	if err != nil {
		return err
	}
	if len(claimed) != 1 || !claimed[0].(bool) {
		return fmt.Errorf("contracts: claimed receipt missing")
	}
	actualClaimed, err := r.number("native_airdrop", airdrop, "totalClaimed")
	if err != nil {
		return err
	}
	if actualClaimed.Cmp(amount) != 0 {
		return fmt.Errorf("contracts: airdrop total claimed differs from budget")
	}
	evmAfter, err := r.evmBalance(recipient)
	if err != nil {
		return err
	}
	if new(big.Int).Sub(evmAfter, evmBefore).Cmp(amount) != 0 {
		return fmt.Errorf("contracts: claim did not pay the selected recipient")
	}
	r.report.Features["native_airdrop_contract_chain_campaign_recipient_bound_claim"] = true
	nativeBefore, err := r.nativeBalance(1)
	if err != nil {
		return err
	}
	receipt, err := r.invoke("withdraw backed airdrop to native wallet", 1, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: amountLamports})
	if err != nil {
		return err
	}
	nativeAfter, err := r.nativeBalance(1)
	if err != nil {
		return err
	}
	want := new(big.Int).SetUint64(nativeBefore)
	want.Add(want, new(big.Int).SetUint64(amountLamports))
	want.Sub(want, new(big.Int).SetUint64(receipt.FeeLamports))
	if want.Cmp(new(big.Int).SetUint64(nativeAfter)) != 0 {
		return fmt.Errorf("contracts: native withdrawal is not exactly amount minus authenticated fee")
	}
	remaining, err := r.evmBalance(recipient)
	if err != nil {
		return err
	}
	if remaining.Cmp(evmBefore) != 0 {
		return fmt.Errorf("contracts: native withdrawal did not debit the backed EVM balance")
	}
	r.report.Features["native_airdrop_backed_withdrawal_and_fee_conservation"] = true
	return nil
}
