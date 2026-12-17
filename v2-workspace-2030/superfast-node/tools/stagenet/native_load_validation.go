package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/internal/posnode"
	"superfast-node/structure"
	"superfast-node/utils"
)

// Runs ONLY after the runner EOF-stops its four owned nodes. Each stored block
// is decoded once per ledger, avoiding N historical RPC proof reconstructions
// per N-transaction block. No original ledger or wallet is opened.
func validateNativeLoadOffline(root string) error {
	return validateStageLoadOffline(root, "native")
}
func validateStageLoadOffline(root, kind string) error {
	if kind != "native" && kind != "erc20-transfer" && kind != "erc20-transferfrom" && kind != "mixed" {
		return fmt.Errorf("unsupported offline load kind")
	}
	var p plan
	if err := readStageJSON(filepath.Join(root, "manifest.json"), &p); err != nil {
		return err
	}
	if p.Root != root || !strings.HasPrefix(p.ChainID, "superfast-stage-") || len(p.Nodes) != 4 || len(p.Users) < 4 || len(p.Users) > 8192 {
		return fmt.Errorf("fresh four-node stage required")
	}
	var input struct {
		ChainID        string              `json:"chain_id"`
		Transactions   []string            `json:"transactions"`
		BalancesBefore map[string]uint64   `json:"balances_before"`
		Program        structure.PublicKey `json:"program"`
		Realm          structure.PublicKey `json:"realm"`
		Token          [20]byte            `json:"token"`
	}
	if err := readStageJSON(filepath.Join(root, kind+"-load-submissions.json"), &input); err != nil {
		return err
	}
	if input.ChainID != p.ChainID || len(input.Transactions) < 1 || len(input.Transactions) > 200000 {
		return fmt.Errorf("native load input mismatch")
	}
	var report struct {
		Complete bool `json:"complete"`
		Count    int  `json:"count"`
		Blocks   []struct {
			Hash         string `json:"hash"`
			StateRoot    string `json:"state_root"`
			ReceiptRoot  string `json:"receipt_root"`
			Transactions int    `json:"transactions"`
		} `json:"blocks"`
	}
	reportName := "throughput-report.json"
	if kind != "native" {
		reportName = kind + "-throughput-report.json"
	}
	if err := readStageJSON(filepath.Join(root, reportName), &report); err != nil {
		return err
	}
	if !report.Complete || report.Count != len(input.Transactions) {
		return fmt.Errorf("load window was incomplete")
	}
	expected := make(map[string]int, len(input.Transactions))
	for i, wire := range input.Transactions {
		if _, ok := expected[wire]; ok {
			return fmt.Errorf("duplicate input")
		}
		expected[wire] = i
	}
	totalFees := uint64(0)
	units := []uint64{}
	events := 0
	for replica, node := range p.Nodes {
		configPath, err := filepath.EvalSymlinks(node.Config)
		if err != nil {
			return err
		}
		configRelative, err := filepath.Rel(root, configPath)
		if err != nil || configRelative == ".." || strings.HasPrefix(configRelative, ".."+string(filepath.Separator)) {
			return fmt.Errorf("config outside this stage")
		}
		// Reuse the node's own public inspection: config.data_path is a root;
		// the actual ledger is scoped below chains/<computed identity>.
		cfg, err := posnode.InspectLocalNodeConfig(configPath)
		if err != nil {
			return err
		}
		if cfg.ChainID != p.ChainID || cfg.NodePeerID != node.PeerID || cfg.ConsensusProtocol != consensus.HotStuff2Protocol {
			return fmt.Errorf("offline stage identity mismatch")
		}
		resolved, err := filepath.EvalSymlinks(cfg.DataPath)
		if err != nil {
			return err
		}
		relative, err := filepath.Rel(root, resolved)
		if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return fmt.Errorf("ledger outside this stage")
		}
		if info, err := os.Stat(filepath.Join(resolved, "CURRENT")); err != nil || !info.Mode().IsRegular() {
			return fmt.Errorf("existing isolated Pebble ledger required")
		}
		store, err := database.OpenStore(database.DatabaseConfig{Path: resolved, Engine: database.EnginePebble, WAL: true, SyncWrites: true})
		if err != nil {
			return fmt.Errorf("owned ledger must be stopped before offline validation: %w", err)
		}
		err = func() error {
			defer store.Close()
			seen := make(map[int]bool, len(expected))
			debits, credits := map[string]uint64{}, map[string]uint64{}
			fees := uint64(0)
			for _, observed := range report.Blocks {
				if observed.Transactions == 0 {
					continue
				}
				hash, e := structure.HashFromBase58(observed.Hash)
				if e != nil {
					return e
				}
				data, e := store.Get(database.TableBlock, hash[:])
				if e != nil {
					return e
				}
				if len(data) == 0 {
					return fmt.Errorf("observed block %s absent from isolated ledger", observed.Hash)
				}
				var record struct {
					Header       consensus.BlockHeader          `json:"header"`
					Transactions []string                       `json:"transactions"`
					Outcomes     []structure.TransactionOutcome `json:"transaction_outcomes"`
				}
				if e = json.Unmarshal(data, &record); e != nil {
					return e
				}
				digest, e := (consensus.BlockProposal{Header: record.Header}).Hash()
				if e != nil || digest != hash || record.Header.ChainID != p.ChainID || record.Header.StateRoot.String() != observed.StateRoot || record.Header.ReceiptRoot.String() != observed.ReceiptRoot || len(record.Transactions) != observed.Transactions || len(record.Outcomes) != len(record.Transactions) {
					return fmt.Errorf("stored block differs from four-node observed header")
				}
				encodedHashes := make([]byte, 0, len(record.Transactions)*32)
				for j, wire := range record.Transactions {
					index, ok := expected[wire]
					if !ok || seen[index] {
						return fmt.Errorf("unexpected or duplicate stored native wire")
					}
					seen[index] = true
					raw, e := base64.StdEncoding.DecodeString(wire)
					if e != nil {
						return e
					}
					tx, e := structure.UnmarshalTransactionBinary(raw)
					if e != nil {
						return e
					}
					valid, e := tx.HasValidSignatures()
					if e != nil || !valid {
						return fmt.Errorf("stored load signature invalid")
					}
					txHash, e := tx.Hash()
					if e != nil {
						return e
					}
					encodedHashes = append(encodedHashes, txHash[:]...)
					outcome := record.Outcomes[j]
					if e = outcome.Validate(tx); e != nil {
						return e
					}
					receipt := outcome.Receipt
					if receipt == nil || receipt.ChainID != p.ChainID || receipt.Status != structure.TransactionStatusConfirmed || receipt.Error != "" {
						return fmt.Errorf("stored load transaction failed")
					}
					message, e := tx.SuperfastMessage()
					if e != nil {
						return e
					}
					native := structure.IsNativeTransferTransaction(tx)
					wantNative := kind == "native" || kind == "mixed" && index%2 == 0
					if native != wantNative {
						return fmt.Errorf("load transaction mix differs from requested ratio")
					}
					debits[message.AccountKeys[0].String()] += receipt.FeeLamports
					if native {
						if receipt.ComputeUnits != structure.DefaultTransferComputeUnits || len(receipt.EVMEvents) != 0 {
							return fmt.Errorf("native compute/event mismatch")
						}
						debits[message.AccountKeys[0].String()] += uint64(index + 1)
						credits[message.AccountKeys[1].String()] += uint64(index + 1)
					} else {
						if receipt.ComputeUnits == 0 || receipt.ComputeUnits > 120000 || len(receipt.EVMEvents) != 1 {
							return fmt.Errorf("ERC20 compute/event mismatch")
						}
						event := receipt.EVMEvents[0]
						if event.Program != input.Program || event.Realm != input.Realm || event.Address != input.Token {
							return fmt.Errorf("ERC20 event domain mismatch")
						}
					}
					if replica == 0 {
						units = append(units, receipt.ComputeUnits)
						events += len(receipt.EVMEvents)
					}
					fees += receipt.FeeLamports
				}
				txRoot, e := structure.NewHash(utils.SHA256(encodedHashes))
				if e != nil || txRoot != record.Header.TxRoot {
					return fmt.Errorf("stored transaction root mismatch")
				}
				receiptRoot, e := structure.ReceiptRoot(record.Outcomes)
				if e != nil || receiptRoot != record.Header.ReceiptRoot {
					return fmt.Errorf("stored native receipt root mismatch")
				}
			}
			if len(seen) != len(expected) {
				return fmt.Errorf("offline native load incomplete")
			}
			initial := uint64(8_000_000_000_000_000) / uint64(len(p.Users))
			for _, address := range p.Users {
				if kind != "native" {
					var ok bool
					initial, ok = input.BalancesBefore[address]
					if !ok {
						return fmt.Errorf("load starting balance missing")
					}
				}
				if debits[address] > initial {
					return fmt.Errorf("native debit exceeds funds")
				}
				key, e := structure.PublicKeyFromBase58(address)
				if e != nil {
					return e
				}
				raw, e := store.Get(database.TableAccount, key[:])
				if e != nil {
					return e
				}
				account, e := structure.UnmarshalAccountBinary(raw)
				if e != nil {
					return e
				}
				if account.Lamports != initial-debits[address]+credits[address] {
					return fmt.Errorf("native final balance conservation failed")
				}
			}
			if replica == 0 {
				totalFees = fees
			} else if totalFees != fees {
				return fmt.Errorf("replica fees differ")
			}
			return nil
		}()
		if err != nil {
			return err
		}
	}
	validationName := "native-load-validation.json"
	result := map[string]any{}
	if kind != "native" {
		validationName = kind + "-validation.json"
		if err := readStageJSON(filepath.Join(root, validationName), &result); err != nil {
			return err
		}
		if result["on_chain_views_and_negative_cases_verified"] != true {
			return fmt.Errorf("contract state/admission validation missing")
		}
	}
	result["complete"] = true
	result["successful_authenticated_receipts"] = len(expected)
	result["signed_bytes_receipt_roots_and_final_balances_verified_on_ledgers"] = 4
	result["synthetic_accounts"] = len(p.Users)
	result["total_fee_lamports"] = totalFees
	result["verification"] = "offline after managed EOF; excluded from timed window"
	result["actual_compute_units"] = units
	result["authenticated_events"] = events
	result["all_four_receipts_verified"] = true
	return save(filepath.Join(root, validationName), result, 0644)
}
func readStageJSON(path string, target any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, target)
}
