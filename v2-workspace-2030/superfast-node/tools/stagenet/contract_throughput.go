package main

import (
	"encoding/base64"
	"fmt"
	"math/big"
	"path/filepath"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/structure"
	"superfast-node/vm"
)

// Complete individually signed transactions use the bounded atomic batch RPC;
// their real gas, fees and shared writable EVM realm are still executed per tx.
func contractThroughput(root string, count, rate, workers int, kind string) error {
	if count < 1 || count > 200000 || rate < 0 || rate > 100000 || workers < 1 || workers > 64 {
		return fmt.Errorf("contract load bounds exceeded")
	}
	if kind != "erc20-transfer" && kind != "erc20-transferfrom" && kind != "mixed" {
		return fmt.Errorf("unknown contract load kind")
	}
	return runStageContracts(root, kind+"-setup-report.json", func(r *stageContractRun, _ uint64) error {
		owner := vm.EVMCallerAddress(vm.Address(r.actors[0].PublicKey))
		recipient := vm.EVMCallerAddress(vm.Address(r.actors[1].PublicKey))
		spender := vm.EVMCallerAddress(vm.Address(r.actors[2].PublicKey))
		initial := big.NewInt(1_000_000_000_000)
		token, err := r.deploy("token", 0, common.Address{}, "Load Token", "LOAD", uint8(0), initial, initial, owner)
		if err != nil {
			return err
		}
		if _, err = r.call(0, "token", token, "approve", 0, spender, new(big.Int).Set(initial)); err != nil {
			return err
		}
		hash, err := r.erc20CommonBlockhash()
		if err != nil {
			return err
		}
		generated := make([]throughputGenerated, count)
		tokenSum, nativeSum := new(big.Int), uint64(0)
		contractCount := 0
		for i := range generated {
			amount := uint64(i + 1)
			var tx structure.Transaction
			if kind == "mixed" && i%2 == 0 {
				tx, err = blockchain.NewTransferTransaction(r.actors[4], r.actors[5].PublicKey, amount, hash)
				nativeSum += amount
			} else {
				method, actor, args := "transfer", 0, []any{recipient, new(big.Int).SetUint64(amount)}
				if kind == "erc20-transferfrom" {
					method, actor, args = "transferFrom", 2, []any{owner, recipient, new(big.Int).SetUint64(amount)}
				}
				data, e := r.abis["token"].Pack(method, args...)
				if e != nil {
					return e
				}
				instruction, e := (structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(token), GasLimit: 120_000, Data: data}).MarshalBinary()
				if e != nil {
					return e
				}
				tx, err = blockchain.NewInvokeContractTransaction(r.actors[actor], r.program.PublicKey, []structure.AccountMeta{{PublicKey: r.realm.PublicKey, IsWritable: true}, {PublicKey: r.actors[actor].PublicKey, IsSigner: true, IsWritable: true}}, instruction, nil, hash)
				tokenSum.Add(tokenSum, new(big.Int).SetUint64(amount))
				contractCount++
			}
			if err != nil {
				return err
			}
			wire, e := tx.MarshalBinary()
			if e != nil {
				return e
			}
			id, e := tx.TxIDString()
			if e != nil {
				return e
			}
			generated[i].tx, generated[i].id, generated[i].wire = tx, id, base64.StdEncoding.EncodeToString(wire)
		}
		payerBefore, payerFees := map[string]uint64{}, map[string]uint64{}
		for actor := range r.actors {
			balance, e := r.nativeBalance(actor)
			if e != nil {
				return e
			}
			payerBefore[r.actors[actor].PublicKey.String()] = balance
		}
		nativeBefore := uint64(0)
		if kind == "mixed" {
			nativeBefore, err = r.nativeBalance(5)
			if err != nil {
				return err
			}
		}
		if err = runThroughputLoad(root, r.plan, generated, rate, workers, false, kind+"-throughput-report.json", kind); err != nil {
			return err
		}
		wires := make([]string, len(generated))
		for i := range generated {
			wires[i] = generated[i].wire
			message, e := generated[i].tx.SuperfastMessage()
			if e != nil {
				return e
			}
			limits := structure.DefaultComputeBudgetLimits()
			limits.MaxComputeUnits = 120000
			if structure.IsNativeTransferTransaction(generated[i].tx) {
				limits.MaxComputeUnits = structure.DefaultTransferComputeUnits
			}
			fee, e := structure.DefaultFeeCalculator().Calculate(1, limits)
			if e != nil {
				return e
			}
			payerFees[message.AccountKeys[0].String()] += fee.TotalFee
		}
		if err = save(filepath.Join(root, kind+"-load-submissions.json"), map[string]any{"chain_id": r.plan.ChainID, "transactions": wires, "balances_before": payerBefore, "program": r.program.PublicKey, "realm": r.realm.PublicKey, "token": [20]byte(token)}, 0644); err != nil {
			return err
		}
		for _, actor := range []int{0, 2, 4} {
			key := r.actors[actor].PublicKey.String()
			after, e := r.nativeBalance(actor)
			if e != nil {
				return e
			}
			wantDebit := payerFees[key]
			if actor == 4 {
				wantDebit += nativeSum
			}
			if payerBefore[key] < after || payerBefore[key]-after != wantDebit {
				return fmt.Errorf("load SFAST payer debit does not equal authenticated fees plus transfers")
			}
		}
		if got, e := r.number("token", token, "balanceOf", recipient); e != nil || got.Cmp(tokenSum) != 0 {
			return fmt.Errorf("load recipient token conservation: %v", e)
		}
		if got, e := r.number("token", token, "balanceOf", owner); e != nil || got.Cmp(new(big.Int).Sub(initial, tokenSum)) != 0 {
			return fmt.Errorf("load owner token conservation: %v", e)
		}
		if got, e := r.number("token", token, "totalSupply"); e != nil || got.Cmp(initial) != 0 {
			return fmt.Errorf("load total supply changed: %v", e)
		}
		wantAllowance := new(big.Int).Set(initial)
		if kind == "erc20-transferfrom" {
			wantAllowance.Sub(wantAllowance, tokenSum)
		}
		if got, e := r.number("token", token, "allowance", owner, spender); e != nil || got.Cmp(wantAllowance) != 0 {
			return fmt.Errorf("load allowance mismatch: %v", e)
		}
		if kind == "mixed" {
			after, e := r.nativeBalance(5)
			if e != nil || after-nativeBefore != nativeSum {
				return fmt.Errorf("mixed native destination conservation: %v", e)
			}
		}
		// Invalid calls go through real simulation and public admission; neither
		// is allowed to mutate the contract or publish a failing transaction.
		for _, negative := range []struct {
			label  string
			actor  int
			method string
			args   []any
		}{
			{"insufficient balance", 1, "transfer", []any{owner, new(big.Int).Set(initial)}},
			{"unauthorized transferFrom", 1, "transferFrom", []any{owner, recipient, big.NewInt(1)}},
		} {
			var head latest
			if err = request(r.plan.Nodes[0].RPC, "getLatestBlockhash", []any{}, &head); err != nil {
				return err
			}
			h, e := structure.HashFromBase58(head.Blockhash)
			if e != nil {
				return e
			}
			tx, e := r.erc20Transaction(token, negative.actor, negative.method, h, negative.args...)
			if e != nil {
				return e
			}
			if _, e = r.simulateERC20(tx, token, negative.label, negative.method, false, "", common.Address{}, common.Address{}, nil); e != nil {
				return e
			}
			wire := base64.StdEncoding.EncodeToString(mustWire(tx))
			for _, node := range r.plan.Nodes {
				before, e := r.erc20RealmHash(node)
				if e != nil {
					return e
				}
				var accepted string
				if e = request(node.RPC, "sendTransaction", []any{wire}, &accepted); e == nil {
					return fmt.Errorf("invalid contract call admitted")
				}
				after, e := r.erc20RealmHash(node)
				if e != nil || before != after {
					return fmt.Errorf("rejected call changed realm")
				}
			}
		}
		r.report.Features["load_receipts_pending_offline_verification"] = true
		r.report.Features["load_supply_balances_allowance_conserved"] = true
		r.report.Features["negative_simulation_and_real_rpc_rejected_without_mutation"] = true
		return save(filepath.Join(root, kind+"-validation.json"), map[string]any{"complete": false, "on_chain_views_and_negative_cases_verified": true, "kind": kind, "count": count, "contract_calls": contractCount, "native_transfers": count - contractCount, "contract_gas_limit": 120000, "block_total_budget": consensus.MaxBlockComputeUnits, "balances_supply_allowance_verified": true, "negative_cases": 2, "finished_at": time.Now().UTC()}, 0644)
	})
}

func mustWire(tx structure.Transaction) []byte {
	wire, err := tx.MarshalBinary()
	if err != nil {
		panic(err)
	}
	return wire
}
