package accountledger

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"testing"

	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/keyidentity"
)

type accountJSON struct {
	AddressHex   string `json:"addressHex"`
	Category     uint8  `json:"category"`
	Presence     uint8  `json:"presence"`
	BalanceLEHex string `json:"balanceLEHex"`
	NextNonce    string `json:"nextNonce"`
	Generation   string `json:"generation"`
}
type stateJSON struct {
	Scope         map[string]string `json:"scope"`
	Parameters    map[string]string `json:"parameters"`
	Accounts      []accountJSON     `json:"accounts"`
	FeeTotalLEHex string            `json:"feeTotalLEHex"`
	Revision      string            `json:"revision"`
}

func bytesHex(t *testing.T, value string, size int) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil || len(b) != size {
		t.Fatalf("bad fixed hex width %d", size)
	}
	return b
}
func u64(t *testing.T, value string) uint64 {
	t.Helper()
	n, err := strconv.ParseUint(value, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != value {
		t.Fatal("noncanonical integer")
	}
	return n
}
func array32(t *testing.T, value string) [32]byte {
	t.Helper()
	var a [32]byte
	copy(a[:], bytesHex(t, value, 32))
	return a
}
func parseScope(t *testing.T, w map[string]string) accountplan.Scope {
	t.Helper()
	return accountplan.Scope{Network: keyidentity.NetworkContext{NetworkID: array32(t, w["networkIDHex"]), ChainIDLE: array32(t, w["chainIDLEHex"]), GenesisHash: array32(t, w["genesisHashHex"])}, RulesDigest: array32(t, w["rulesDigestHex"]), Height: u64(t, w["height"])}
}
func parseParams(t *testing.T, w map[string]string) accountplan.Parameters {
	t.Helper()
	return accountplan.Parameters{MinimumBalanceLE: array32(t, w["minimumBalanceLEHex"]), MaxValidSpan: u64(t, w["maxValidSpan"]), MaxTxUnits: u64(t, w["maxTxUnits"]), TransferUnits: u64(t, w["transferUnits"]), CloseUnits: u64(t, w["closeUnits"]), UnitPriceLE: array32(t, w["unitPriceLEHex"])}
}
func parseState(t *testing.T, w stateJSON) StateSnapshot {
	t.Helper()
	accounts := make([]accountplan.Account, len(w.Accounts))
	for i, a := range w.Accounts {
		var address [20]byte
		copy(address[:], bytesHex(t, a.AddressHex, 20))
		accounts[i] = accountplan.Account{Address: address, Category: a.Category, Presence: a.Presence, BalanceLE: array32(t, a.BalanceLEHex), NextNonce: u64(t, a.NextNonce), Generation: u64(t, a.Generation)}
	}
	return StateSnapshot{Scope: parseScope(t, w.Scope), Parameters: parseParams(t, w.Parameters), Accounts: accounts, FeeTotalLE: array32(t, w.FeeTotalLEHex), Revision: u64(t, w.Revision), Trust: "unverified_development_state"}
}

func TestIndependentStateVectors(t *testing.T) {
	var corpus struct {
		Format  string `json:"format"`
		Version string `json:"version"`
		Cases   []struct {
			ID         string    `json:"id"`
			Initial    stateJSON `json:"initial"`
			Operations []struct {
				Action     string            `json:"action"`
				Handle     string            `json:"handle"`
				RawHex     string            `json:"rawHex"`
				Scope      map[string]string `json:"scope"`
				Parameters map[string]string `json:"parameters"`
				Expected   struct {
					OK        bool      `json:"ok"`
					ErrorCode *string   `json:"errorCode"`
					State     stateJSON `json:"state"`
				} `json:"expected"`
			} `json:"operations"`
		} `json:"cases"`
	}
	p := filepath.Join("..", "..", "..", "..", "tests", "vectors", "transactions", "account-ledger-v0.1.json")
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	decoder := json.NewDecoder(f)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&corpus); err != nil {
		t.Fatal(err)
	}
	if corpus.Format != "superfast.f3.account-ledger-vectors.v1" || corpus.Version != Version || len(corpus.Cases) != 13 {
		t.Fatal("corpus identity")
	}
	facts := 0
	for _, tc := range corpus.Cases {
		t.Run(tc.ID, func(t *testing.T) {
			v := parseState(t, tc.Initial)
			s := newStore(t, DevelopmentState{Scope: v.Scope, Parameters: v.Parameters, Accounts: v.Accounts, FeeTotalLE: v.FeeTotalLE})
			handles := map[string]Prepared{}
			for index, op := range tc.Operations {
				facts++
				var err error
				raw, decodeErr := hex.DecodeString(op.RawHex)
				if decodeErr != nil {
					t.Fatal(decodeErr)
				}
				switch op.Action {
				case "prepare":
					var h Prepared
					h, err = s.Prepare(raw)
					if err == nil {
						handles[op.Handle] = h
						projection, e := s.Inspect(h)
						if e != nil || !reflect.DeepEqual(projection.Raw, raw) || projection.SignatureVerified || projection.Applied {
							t.Fatal("prepare projection")
						}
					} else if h.data != nil {
						t.Fatal("failed nonzero handle")
					}
				case "commit":
					var r Receipt
					r, err = s.Commit(handles[op.Handle], raw)
					if err != nil && !reflect.DeepEqual(r, Receipt{}) {
						t.Fatal("failed receipt")
					}
					if err == nil && (!r.LocalCommitted || r.Durable || r.SignatureVerified) {
						t.Fatal("commit scope")
					}
				case "context":
					err = s.AdvanceDevelopmentContext(parseScope(t, op.Scope), parseParams(t, op.Parameters))
				default:
					t.Fatal("unknown action")
				}
				if op.Expected.OK {
					if err != nil || op.Expected.ErrorCode != nil {
						t.Fatalf("op%d unexpected error %v", index, err)
					}
				} else {
					if op.Expected.ErrorCode == nil {
						t.Fatal("missing error")
					}
					code(t, err, *op.Expected.ErrorCode)
				}
				if !reflect.DeepEqual(snapshot(t, s), parseState(t, op.Expected.State)) {
					t.Fatalf("op%d state differs from independent facts", index)
				}
			}
		})
	}
	if facts != 43 {
		t.Fatal("fact count")
	}
}
