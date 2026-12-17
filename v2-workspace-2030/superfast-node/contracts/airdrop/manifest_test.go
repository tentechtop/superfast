package airdrop

import (
	"bytes"
	"encoding/json"
	"math"
	"os"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/structure"
	"superfast-node/vm"
)

type walletVector struct {
	Name     string            `json:"name"`
	Request  Request           `json:"request"`
	Inputs   []InputAllocation `json:"inputs"`
	Expected struct {
		Factory     string       `json:"factory"`
		ChainID     string       `json:"chain_id"`
		Root        string       `json:"merkle_root"`
		Leaves      []string     `json:"leaves"`
		Allocations []Allocation `json:"allocations"`
	} `json:"expected"`
}

func walletVectors(t *testing.T) []walletVector {
	t.Helper()
	data, err := os.ReadFile("testdata/wallet-merkle-vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Schema string         `json:"schema"`
		Cases  []walletVector `json:"cases"`
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Schema != "superfast.wallet.airdrop.cross-language-vectors.v1" || len(fixture.Cases) != 2 {
		t.Fatal("unexpected public wallet fixture")
	}
	return fixture.Cases
}

func TestManifestMatchesActualWalletSingleAndThreeLeafVectors(t *testing.T) {
	for _, vector := range walletVectors(t) {
		t.Run(vector.Name, func(t *testing.T) {
			manifest, err := Build(vector.Request, vector.Inputs)
			if err != nil {
				t.Fatal(err)
			}
			if manifest.ChainID != vector.Expected.ChainID || manifest.Root != vector.Expected.Root || !reflect.DeepEqual(manifest.Allocations, vector.Expected.Allocations) {
				t.Fatal("Go domain, leaf tree or proof differs from actual wallet.airdropLeaf fixture")
			}
			chainID := vm.EVMChainID(vector.Request.NativeChainID, vm.Address(structure.MustPublicKeyFromBase58(manifest.Program)), vm.Address(structure.MustPublicKeyFromBase58(manifest.State)))
			for index, allocation := range manifest.Allocations {
				owner, err := parseNativeAddress(allocation.Owner, true)
				if err != nil {
					t.Fatal(err)
				}
				amount, _ := strconv.ParseUint(allocation.AmountLamports, 10, 64)
				expiry, _ := strconv.ParseUint(manifest.Expiry, 10, 64)
				leaf := Leaf(chainID, common.HexToAddress(manifest.Contract), common.HexToHash(manifest.Campaign), uint64(index), vm.EVMCallerAddress(vm.Address(owner)), amount, expiry)
				if leaf.Hex() != vector.Expected.Leaves[index] {
					t.Fatal("Go leaf differs from wallet ABI double-hash")
				}
				proof := make([]common.Hash, len(allocation.Proof))
				for i, text := range allocation.Proof {
					proof[i] = common.HexToHash(text)
				}
				if !Verify(leaf, proof, common.HexToHash(manifest.Root)) {
					t.Fatal("generated proof invalid")
				}
				if Verify(common.HexToHash("0x01"), proof, common.HexToHash(manifest.Root)) {
					t.Fatal("tampered leaf accepted")
				}
				payload, err := json.Marshal(manifest.ClaimPayloads[index])
				if err != nil {
					t.Fatal(err)
				}
				var fields map[string]any
				if err := json.Unmarshal(payload, &fields); err != nil {
					t.Fatal(err)
				}
				if len(fields) != 9 || fields["type"] != "superfast_airdrop_claim" || fields["index"] != allocation.Index || fields["amountLamports"] != allocation.AmountLamports {
					t.Fatal("scanner payload does not match wallet's strict public whitelist")
				}
			}
		})
	}
}

func TestAllocationInputIsStrictSingleJSONAndExactPositiveInteger(t *testing.T) {
	owner := walletVectors(t)[0].Inputs[0].Owner
	for name, input := range map[string]string{
		"unknown":              `[{"owner":"` + owner + `","amountLamports":1,"secret":"forbidden"}]`,
		"case":                 `[{"Owner":"` + owner + `","amountLamports":1}]`,
		"duplicateOwnerField":  `[{"owner":"` + owner + `","owner":"` + owner + `","amountLamports":1}]`,
		"duplicateAmountField": `[{"owner":"` + owner + `","amountLamports":1,"amountLamports":2}]`,
		"extraJSON":            `[{"owner":"` + owner + `","amountLamports":1}] []`,
		"trailing":             `[{"owner":"` + owner + `","amountLamports":1}] x`,
		"missing":              `[{"owner":"` + owner + `"}]`, "null": `null`, "empty": `[]`, "notArray": `{}`, "notObject": `[1]`,
		"fraction": `[{"owner":"` + owner + `","amountLamports":1.5}]`, "exponent": `[{"owner":"` + owner + `","amountLamports":1e3}]`,
		"negative": `[{"owner":"` + owner + `","amountLamports":-1}]`, "zero": `[{"owner":"` + owner + `","amountLamports":"0"}]`,
		"overflow": `[{"owner":"` + owner + `","amountLamports":18446744073709551616}]`, "bool": `[{"owner":"` + owner + `","amountLamports":true}]`,
		"wrongOwnerType": `[{"owner":null,"amountLamports":1}]`,
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := ReadAllocations(strings.NewReader(input)); err == nil {
				t.Fatal("malformed or ambiguous input accepted")
			}
		})
	}
	for _, value := range []string{`18446744073709551615`, `"18446744073709551615"`} {
		entries, err := ReadAllocations(strings.NewReader(`[{"owner":"` + owner + `","amountLamports":` + value + `}]`))
		if err != nil || entries[0].AmountLamports != strconv.FormatUint(math.MaxUint64, 10) {
			t.Fatal("uint64 number was rounded")
		}
	}
}

func TestManifestRejectsDuplicateOwnersOverflowAndFirstRoundOverspend(t *testing.T) {
	v := walletVectors(t)[1]
	owner, _ := parseNativeAddress(v.Inputs[0].Owner, true)
	for name, inputs := range map[string][]InputAllocation{
		"rawAndTduplicate":           {{Owner: owner.String(), AmountLamports: "1"}, {Owner: "T" + owner.String(), AmountLamports: "2"}},
		"uint64sum":                  {{Owner: v.Inputs[0].Owner, AmountLamports: strconv.FormatUint(math.MaxUint64, 10)}, {Owner: v.Inputs[1].Owner, AmountLamports: "1"}},
		"overFirstRound":             {{Owner: owner.String(), AmountLamports: strconv.FormatUint(MaxBudgetLamports+1, 10)}},
		"largeExact":                 {{Owner: owner.String(), AmountLamports: "9007199254740993"}},
		"reservedRaw":                {{Owner: structure.HotStuff2IssuanceAccountID.String(), AmountLamports: "1"}},
		"reservedT":                  {{Owner: "T" + structure.HotStuff2IssuanceAccountID.String(), AmountLamports: "1"}},
		"unsupported_address_prefix": {{Owner: "Z" + owner.String(), AmountLamports: "1"}},
		"aliasesProgram":             {{Owner: v.Request.Program, AmountLamports: "1"}},
		"zero":                       {{Owner: owner.String(), AmountLamports: "0"}},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := Build(v.Request, inputs); err == nil {
				t.Fatal("invalid or overspent manifest accepted")
			}
		})
	}
	manifest, err := Build(v.Request, []InputAllocation{{Owner: owner.String(), AmountLamports: strconv.FormatUint(MaxBudgetLamports, 10)}})
	if err != nil || manifest.BudgetLamports != strconv.FormatUint(MaxBudgetLamports, 10) {
		t.Fatal("exact first-round budget rejected")
	}
}

func TestNativeTAddressNormalizationRetainsRawKeysBeginningWithT(t *testing.T) {
	var raw structure.PublicKey
	for attempt := 0; attempt < 100000; attempt++ {
		raw = structure.PublicKey(crypto.Keccak256Hash([]byte(strconv.Itoa(attempt))))
		if strings.HasPrefix(raw.String(), "T") {
			break
		}
	}
	if !strings.HasPrefix(raw.String(), "T") {
		t.Fatal("fixture raw T key not found")
	}
	for _, text := range []string{raw.String(), "T" + raw.String()} {
		got, err := parseNativeAddress(text, true)
		if err != nil || got != raw {
			t.Fatal("raw T key lost a real public-key byte")
		}
	}
	v := walletVectors(t)[0]
	a, err := Build(v.Request, []InputAllocation{{Owner: raw.String(), AmountLamports: "1"}})
	if err != nil {
		t.Fatal(err)
	}
	b, err := Build(v.Request, []InputAllocation{{Owner: "T" + raw.String(), AmountLamports: "1"}})
	if err != nil || a.Root != b.Root {
		t.Fatal("T display prefix changed recipient domain")
	}
}

func TestEveryPublicDomainFieldChangesMerkleRoot(t *testing.T) {
	v := walletVectors(t)[1]
	original, err := Build(v.Request, v.Inputs)
	if err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(*Request){
		func(r *Request) { r.NativeChainID += "-other" }, func(r *Request) { r.Program = structure.PublicKey{15}.String() }, func(r *Request) { r.State = structure.PublicKey{16}.String() },
		func(r *Request) { r.ExpectedContract = "0x" + strings.Repeat("11", 20) }, func(r *Request) { r.Campaign = "0x" + strings.Repeat("cd", 32) }, func(r *Request) { r.Expiry = "1800000101" },
	} {
		request := v.Request
		mutate(&request)
		changed, err := Build(request, v.Inputs)
		if err != nil || changed.Root == original.Root {
			t.Fatal("public domain mutation did not change root")
		}
	}
	for _, request := range []Request{{}, func() Request { r := v.Request; r.Campaign = "0x" + strings.Repeat("00", 32); return r }(), func() Request { r := v.Request; r.ExpectedContract = "0x00"; return r }(), func() Request { r := v.Request; r.State = r.Program; return r }(), func() Request { r := v.Request; r.Expiry = "1e9"; return r }()} {
		if _, err := Build(request, v.Inputs); err == nil {
			t.Fatal("invalid domain accepted")
		}
	}
	changed := append([]InputAllocation(nil), v.Inputs...)
	changed[0], changed[1] = changed[1], changed[0]
	manifest, err := Build(v.Request, changed)
	if err != nil || manifest.Root == original.Root {
		t.Fatal("input reordering silently reused old indexes")
	}
	before, _ := json.Marshal(v.Inputs)
	_, _ = Build(v.Request, v.Inputs)
	after, _ := json.Marshal(v.Inputs)
	if !bytes.Equal(before, after) {
		t.Fatal("build mutated input allocations")
	}
}
