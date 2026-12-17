package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"superfast-node/blockchain"
	"superfast-node/rpc"
	"superfast-node/structure"
	"superfast-node/vm"
)

type stageERC20Actor struct {
	Role   string `json:"role"`
	Native string `json:"native"`
	EVM    string `json:"evm"`
}

type stageERC20Event struct {
	Address string   `json:"address"`
	Topics  []string `json:"topics"`
	Data    string   `json:"data"`
	Offset  int      `json:"offset"`
	Length  int      `json:"length"`
}

type stageERC20NodeSimulation struct {
	Node            int               `json:"node"`
	Status          string            `json:"status"`
	Error           string            `json:"error,omitempty"`
	ComputeUnits    uint64            `json:"compute_units"`
	RealmHashBefore string            `json:"realm_hash_before"`
	RealmHashAfter  string            `json:"realm_hash_after"`
	ReturnDataHex   string            `json:"return_data_hex,omitempty"`
	SimulatedEvents []stageERC20Event `json:"simulated_events,omitempty"`
}

type stageERC20Simulation struct {
	Label           string                     `json:"label"`
	Method          string                     `json:"method"`
	Signature       string                     `json:"signature"`
	ExpectedSuccess bool                       `json:"expected_success"`
	Submitted       bool                       `json:"submitted"`
	Nodes           []stageERC20NodeSimulation `json:"nodes"`
}

type stageERC20State struct {
	Label            string   `json:"label"`
	BalancesRaw      []string `json:"balances_raw"`
	AllowanceRaw     string   `json:"owner_spender_allowance_raw"`
	TotalSupplyRaw   string   `json:"total_supply_raw"`
	Conserved        bool     `json:"conserved"`
	AllFourFinalized bool     `json:"all_four_finalized"`
}

type stageERC20Result struct {
	Contract       string                 `json:"contract"`
	Name           string                 `json:"name"`
	Symbol         string                 `json:"symbol"`
	Decimals       uint8                  `json:"decimals"`
	CapRaw         string                 `json:"cap_raw"`
	InitialRaw     string                 `json:"initial_raw"`
	Owner          string                 `json:"owner"`
	Actors         []stageERC20Actor      `json:"actors"`
	States         []stageERC20State      `json:"states"`
	Simulations    []stageERC20Simulation `json:"simulations"`
	EventEvidence  string                 `json:"event_evidence"`
	MetadataOnFour bool                   `json:"metadata_verified_on_four_nodes"`
	Complete       bool                   `json:"complete"`
}

// exerciseERC20 deploys only the pinned token template. Its units are independent
// of native SFAST supply; every state check reads the four finalized replicas.
func (r *stageContractRun) exerciseERC20(_ uint64) error {
	unit := new(big.Int).Exp(big.NewInt(10), big.NewInt(18), nil)
	amount := func(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), unit) }
	initial := amount(1_000_000)
	addresses := make([]common.Address, 3)
	result := &stageERC20Result{Name: "superfast Stage Token", Symbol: "SFT", Decimals: 18, CapRaw: initial.String(), InitialRaw: initial.String(), EventEvidence: "Events below are from signed transaction simulation, not historical finalized receipt logs; actual execution is verified separately by four-node finalized inclusion and state reads."}
	r.report.ERC20 = result
	for i, role := range []string{"owner", "recipient", "spender"} {
		addresses[i] = vm.EVMCallerAddress(vm.Address(r.actors[i].PublicKey))
		result.Actors = append(result.Actors, stageERC20Actor{Role: role, Native: r.actors[i].PublicKey.String(), EVM: addresses[i].Hex()})
	}
	owner, recipient, spender := addresses[0], addresses[1], addresses[2]
	token, err := r.deploy("token", 0, common.Address{}, result.Name, result.Symbol, result.Decimals, initial, initial, owner)
	if err != nil {
		return err
	}
	result.Contract, result.Owner = token.Hex(), owner.Hex()
	for method, want := range map[string]any{"name": result.Name, "symbol": result.Symbol, "decimals": result.Decimals, "owner": owner, "paused": false} {
		values, e := r.view("token", token, method)
		if e != nil {
			return e
		}
		if len(values) != 1 || values[0] != want {
			return fmt.Errorf("erc20: %s metadata differs from constructor", method)
		}
	}
	if cap, e := r.number("token", token, "cap"); e != nil || cap.Cmp(initial) != 0 {
		return fmt.Errorf("erc20: cap differs from constructor: %v", e)
	}
	result.MetadataOnFour = true
	balances := []*big.Int{new(big.Int).Set(initial), new(big.Int), new(big.Int)}
	allowance, supply := new(big.Int), new(big.Int).Set(initial)
	check := func(label string) error {
		return r.checkERC20State(result, token, addresses, label, balances, allowance, supply)
	}
	if err = check("initial issuance"); err != nil {
		return err
	}
	reject := func(label string, actor int, method string, args ...any) error {
		return r.simulateERC20Rejection(result, token, label, actor, method, args...)
	}
	if err = reject("insufficient balance", 0, "transfer", recipient, new(big.Int).Add(initial, big.NewInt(1))); err != nil {
		return err
	}
	if err = reject("no authorization", 1, "transferFrom", owner, recipient, big.NewInt(1)); err != nil {
		return err
	}
	if err = reject("non-owner mint", 1, "mint", recipient, big.NewInt(1)); err != nil {
		return err
	}
	if err = reject("cap exceeded", 0, "mint", owner, big.NewInt(1)); err != nil {
		return err
	}
	transferAmount := new(big.Int).Quo(amount(251), big.NewInt(2))
	if err = r.executeERC20Step(result, token, "transfer 125.5", 0, "transfer", "Transfer", owner, recipient, transferAmount, recipient, transferAmount); err != nil {
		return err
	}
	balances[0].Sub(balances[0], transferAmount)
	balances[1].Add(balances[1], transferAmount)
	if err = check("after transfer 125.5"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "approve 50", 0, "approve", "Approval", owner, spender, amount(50), spender, amount(50)); err != nil {
		return err
	}
	allowance.Set(amount(50))
	if err = check("after approve 50"); err != nil {
		return err
	}
	if err = reject("exceeds allowance", 2, "transferFrom", owner, recipient, amount(51)); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "transferFrom 20", 2, "transferFrom", "Transfer", owner, recipient, amount(20), owner, recipient, amount(20)); err != nil {
		return err
	}
	balances[0].Sub(balances[0], amount(20))
	balances[1].Add(balances[1], amount(20))
	allowance.Sub(allowance, amount(20))
	if err = check("after transferFrom 20"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "zero transfer", 0, "transfer", "Transfer", owner, recipient, new(big.Int), recipient, new(big.Int)); err != nil {
		return err
	}
	if err = check("after zero transfer"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "self transfer 10", 0, "transfer", "Transfer", owner, owner, amount(10), owner, amount(10)); err != nil {
		return err
	}
	if err = check("after self transfer"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "revoke allowance", 0, "approve", "Approval", owner, spender, new(big.Int), spender, new(big.Int)); err != nil {
		return err
	}
	allowance.SetInt64(0)
	if err = check("after revoke allowance"); err != nil {
		return err
	}
	if err = reject("transferFrom after revoke", 2, "transferFrom", owner, recipient, big.NewInt(1)); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "zero transferFrom", 2, "transferFrom", "Transfer", owner, recipient, new(big.Int), owner, recipient, new(big.Int)); err != nil {
		return err
	}
	if err = check("after zero transferFrom"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "burn 10", 0, "burn", "Transfer", owner, common.Address{}, amount(10), amount(10)); err != nil {
		return err
	}
	balances[0].Sub(balances[0], amount(10))
	supply.Sub(supply, amount(10))
	if err = check("after burn 10"); err != nil {
		return err
	}
	if err = r.executeERC20Step(result, token, "restore minted 10", 0, "mint", "Transfer", common.Address{}, owner, amount(10), owner, amount(10)); err != nil {
		return err
	}
	balances[0].Add(balances[0], amount(10))
	supply.Add(supply, amount(10))
	if err = check("final balances"); err != nil {
		return err
	}
	result.Complete = true
	r.report.Features["erc20_metadata_transfer_approve_transferFrom_supply_and_reverts"] = true
	return nil
}

func (r *stageContractRun) checkERC20State(result *stageERC20Result, token common.Address, addresses []common.Address, label string, balances []*big.Int, allowance, supply *big.Int) error {
	state := stageERC20State{Label: label}
	sum := new(big.Int)
	for i, address := range addresses {
		actual, err := r.number("token", token, "balanceOf", address)
		if err != nil {
			return err
		}
		if actual.Cmp(balances[i]) != 0 {
			return fmt.Errorf("erc20 %s: actor%d balance=%s want %s", label, i, actual, balances[i])
		}
		state.BalancesRaw = append(state.BalancesRaw, actual.String())
		sum.Add(sum, actual)
	}
	actual, err := r.number("token", token, "allowance", addresses[0], addresses[2])
	if err != nil {
		return err
	}
	if actual.Cmp(allowance) != 0 {
		return fmt.Errorf("erc20 %s: allowance=%s want %s", label, actual, allowance)
	}
	state.AllowanceRaw = actual.String()
	actual, err = r.number("token", token, "totalSupply")
	if err != nil {
		return err
	}
	if actual.Cmp(supply) != 0 || actual.Cmp(sum) != 0 {
		return fmt.Errorf("erc20 %s: supply or balance conservation failed", label)
	}
	state.TotalSupplyRaw, state.Conserved, state.AllFourFinalized = actual.String(), true, true
	result.States = append(result.States, state)
	return nil
}

func (r *stageContractRun) erc20Transaction(token common.Address, actor int, method string, hash structure.Hash, args ...any) (structure.Transaction, error) {
	data, err := r.abis["token"].Pack(method, args...)
	if err != nil {
		return structure.Transaction{}, err
	}
	instruction, err := (structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(token), GasLimit: 1_400_000, Data: data}).MarshalBinary()
	if err != nil {
		return structure.Transaction{}, err
	}
	return blockchain.NewInvokeContractTransaction(r.actors[actor], r.program.PublicKey, []structure.AccountMeta{{PublicKey: r.realm.PublicKey, IsWritable: true}, {PublicKey: r.actors[actor].PublicKey, IsSigner: true, IsWritable: true}}, instruction, nil, hash)
}

func (r *stageContractRun) executeERC20Step(result *stageERC20Result, token common.Address, label string, actor int, method, event string, from, to common.Address, amount *big.Int, args ...any) error {
	_, err := r.submit("erc20 "+label, func(hash structure.Hash) (structure.Transaction, error) {
		hash, err := r.erc20CommonBlockhash()
		if err != nil {
			return structure.Transaction{}, err
		}
		tx, err := r.erc20Transaction(token, actor, method, hash, args...)
		if err != nil {
			return tx, err
		}
		simulation, err := r.simulateERC20(tx, token, label, method, true, event, from, to, amount)
		if err != nil {
			return tx, err
		}
		simulation.Submitted = true
		result.Simulations = append(result.Simulations, simulation)
		// Return exactly the transaction whose signature and wire were simulated.
		return tx, nil
	})
	return err
}

func (r *stageContractRun) simulateERC20Rejection(result *stageERC20Result, token common.Address, label string, actor int, method string, args ...any) error {
	hash, err := r.erc20CommonBlockhash()
	if err != nil {
		return err
	}
	tx, err := r.erc20Transaction(token, actor, method, hash, args...)
	if err != nil {
		return err
	}
	simulation, err := r.simulateERC20(tx, token, label, method, false, "", common.Address{}, common.Address{}, nil)
	if err != nil {
		return err
	}
	result.Simulations = append(result.Simulations, simulation)
	return nil
}

func (r *stageContractRun) erc20CommonBlockhash() (structure.Hash, error) {
	for i := len(r.report.Transactions) - 1; i >= 0; i-- {
		last := r.report.Transactions[i]
		if last.AllFourFinalized && last.Blockhash != "" {
			return structure.HashFromBase58(last.Blockhash)
		}
	}
	return structure.Hash{}, fmt.Errorf("erc20: no common finalized recent blockhash")
}

func (r *stageContractRun) erc20RealmHash(node nodePlan) (string, error) {
	var account rpc.AccountInfoResult
	if err := request(node.RPC, "getAccountInfo", []any{r.report.Realm}, &account); err != nil {
		return "", err
	}
	data, err := base64.StdEncoding.DecodeString(account.DataBase64)
	if err != nil || !account.Exists || account.DataRedacted || account.Owner != r.report.Program || len(data) == 0 || account.DataLength != len(data) {
		return "", fmt.Errorf("erc20: realm bytes unavailable on node%d", node.Index)
	}
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:]), nil
}

func (r *stageContractRun) simulateERC20(tx structure.Transaction, token common.Address, label, method string, success bool, event string, from, to common.Address, amount *big.Int) (stageERC20Simulation, error) {
	record := stageERC20Simulation{Label: label, Method: method, ExpectedSuccess: success}
	wire, err := tx.MarshalBinary()
	if err != nil {
		return record, err
	}
	record.Signature, err = tx.TxIDString()
	if err != nil {
		return record, err
	}
	var commonHash string
	for _, node := range r.plan.Nodes {
		before, err := r.erc20RealmHash(node)
		if err != nil {
			return record, err
		}
		if commonHash != "" && commonHash != before {
			return record, fmt.Errorf("erc20 %s: replica realm data differs before simulation", label)
		}
		commonHash = before
		var output rpc.TransactionSimulationResult
		if err = request(node.RPC, "simulateTransaction", []any{base64.StdEncoding.EncodeToString(wire)}, &output); err != nil {
			return record, fmt.Errorf("erc20 %s node%d simulation RPC failed: %w", label, node.Index, err)
		}
		after, err := r.erc20RealmHash(node)
		if err != nil {
			return record, err
		}
		if before != after {
			return record, fmt.Errorf("erc20 %s: simulation changed realm bytes on node%d", label, node.Index)
		}
		entry := stageERC20NodeSimulation{Node: node.Index, Status: output.Status, ComputeUnits: output.ComputeUnitsConsumed, RealmHashBefore: before, RealmHashAfter: after}
		if output.Error != nil {
			entry.Error = output.Error.Message
		}
		if !success {
			if output.Status != "failed" || output.Error == nil || output.Error.Code != uint16(structure.TransactionErrorCodeInstructionError) || output.Error.InstructionIndex == nil || output.Error.InstructionCode == nil || !strings.Contains(output.Error.Message, "EVM: execution reverted") || output.ComputeUnitsConsumed == 0 {
				return record, fmt.Errorf("erc20 %s node%d: expected actual EVM revert, got %s %s", label, node.Index, output.Status, entry.Error)
			}
		} else {
			if output.Status != "confirmed" || output.Error != nil || output.ReturnData == nil || output.ReturnData.Program != r.report.Program {
				return record, fmt.Errorf("erc20 %s node%d: simulation did not succeed: %s %s", label, node.Index, output.Status, entry.Error)
			}
			returned, e := base64.StdEncoding.DecodeString(output.ReturnData.DataBase64)
			if e != nil {
				return record, e
			}
			entry.ReturnDataHex = "0x" + hex.EncodeToString(returned)
			values, e := r.abis["token"].Unpack(method, returned)
			if e != nil {
				return record, e
			}
			if method == "transfer" || method == "transferFrom" || method == "approve" {
				if len(values) != 1 || values[0] != true {
					return record, fmt.Errorf("erc20 %s: expected ABI bool true", label)
				}
			} else if len(values) != 0 {
				return record, fmt.Errorf("erc20 %s: unexpected ABI return value", label)
			}
			for _, log := range output.LogMessages {
				if !strings.HasPrefix(log, "evm:") {
					continue
				}
				var emitted stageERC20Event
				if e = json.Unmarshal([]byte(strings.TrimPrefix(log, "evm:")), &emitted); e != nil {
					return record, e
				}
				entry.SimulatedEvents = append(entry.SimulatedEvents, emitted)
			}
			if len(entry.SimulatedEvents) != 1 {
				return record, fmt.Errorf("erc20 %s: expected one simulated %s event", label, event)
			}
			emitted := entry.SimulatedEvents[0]
			expectedTopics := []common.Hash{r.abis["token"].Events[event].ID, common.BytesToHash(from.Bytes()), common.BytesToHash(to.Bytes())}
			if !strings.EqualFold(emitted.Address, token.Hex()) || len(emitted.Topics) != len(expectedTopics) || emitted.Offset != 0 || emitted.Length != 32 {
				return record, fmt.Errorf("erc20 %s: malformed simulated event", label)
			}
			for i, expected := range expectedTopics {
				if !strings.EqualFold(emitted.Topics[i], expected.Hex()) {
					return record, fmt.Errorf("erc20 %s: simulated event topic%d differs", label, i)
				}
			}
			data, e := hex.DecodeString(strings.TrimPrefix(emitted.Data, "0x"))
			if e != nil || !bytes.Equal(data, common.LeftPadBytes(amount.Bytes(), 32)) {
				return record, fmt.Errorf("erc20 %s: simulated event amount differs", label)
			}
		}
		record.Nodes = append(record.Nodes, entry)
	}
	return record, nil
}
