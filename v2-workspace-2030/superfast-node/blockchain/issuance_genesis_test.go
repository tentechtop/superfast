package blockchain

import (
	"bytes"
	"errors"
	"math/big"
	"reflect"
	"testing"

	"superfast-node/structure"
)

func TestIssuanceGenesisFundsRentFromOriginalTreasuryWithoutChangingSupply(t *testing.T) {
	genesis := testGenesis(t)
	genesis.InitialSupplyLamports = 10_000_000_000_000_000_000
	var err error
	genesis.TreasuryAddress, err = structure.PublicKeyFromBase58("9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP")
	if err != nil {
		t.Fatal(err)
	}
	legacy, legacyHead, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	genesis.HotStuff2Issuance = true
	upgraded, head, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	rent, err := structure.MinimumBalanceForRentExemption(structure.HotStuff2IssuanceAccountDataSize)
	if err != nil {
		t.Fatal(err)
	}
	if len(upgraded.Accounts) != len(legacy.Accounts)+1 {
		t.Fatal("issuance genesis added unexpected accounts")
	}
	total := new(big.Int)
	seen := make(map[structure.PublicKey]struct{}, len(upgraded.Accounts))
	for _, entry := range upgraded.Accounts {
		if _, exists := seen[entry.Address]; exists {
			t.Fatal("duplicate address in genesis state")
		}
		seen[entry.Address] = struct{}{}
		total.Add(total, new(big.Int).SetUint64(entry.Account.Lamports))
	}
	if total.Cmp(new(big.Int).SetUint64(genesis.InitialSupplyLamports)) != 0 {
		t.Fatalf("issuance rent changed original supply: %s", total)
	}
	clock := findAccount(t, upgraded, structure.HotStuff2IssuanceAccountID).Account
	if clock.Owner != structure.HotStuff2IssuanceOwnerID || clock.Executable || clock.Lamports != rent || len(clock.Data) != 8192 || !bytes.Equal(clock.Data, make([]byte, 8192)) {
		t.Fatal("issuance account is not an empty, rent-funded consensus account")
	}
	oldTreasury := findAccount(t, legacy, genesis.TreasuryAddress).Account
	newTreasury := findAccount(t, upgraded, genesis.TreasuryAddress).Account
	if newTreasury.Lamports != oldTreasury.Lamports-rent || newTreasury.Owner != structure.DefaultBuiltinProgramIDs.System || newTreasury.Executable || len(newTreasury.Data) != 0 {
		t.Fatal("genesis treasury identity or balance changed beyond issuance rent")
	}
	for _, entry := range legacy.Accounts {
		if entry.Address == genesis.TreasuryAddress {
			continue
		}
		if !reflect.DeepEqual(entry.Account, findAccount(t, upgraded, entry.Address).Account) {
			t.Fatal("issuance activation changed a pre-existing funded or validator account")
		}
	}
	if head.StateRoot == legacyHead.StateRoot || head.ChainID != genesis.ChainID {
		t.Fatal("issuance state was not included in genesis identity")
	}
	for _, entry := range legacy.Accounts {
		if structure.IsConsensusReservedAddress(entry.Address) {
			t.Fatal("legacy genesis unexpectedly created a consensus issuance account")
		}
	}
}

func TestIssuanceGenesisRejectsReservedAddressRoleConflicts(t *testing.T) {
	for _, address := range []structure.PublicKey{structure.HotStuff2IssuanceAccountID, structure.HotStuff2IssuanceOwnerID} {
		for _, enabled := range []bool{false, true} {
			for _, role := range []string{"treasury", "funded", "validator", "staker"} {
				t.Run(address.String()+"/"+role+"/enabled_"+map[bool]string{false: "false", true: "true"}[enabled], func(t *testing.T) {
					genesis := testGenesis(t)
					genesis.HotStuff2Issuance = enabled
					if role == "treasury" {
						genesis.TreasuryAddress = address
					}
					if role == "funded" {
						genesis.FundedAccounts[0].Address = address
					}
					if role == "validator" {
						genesis.InitialValidators[0].ValidatorAddress = address
					}
					if role == "staker" {
						genesis.InitialValidators[0].StakerAddress = address
					}
					if _, _, err := BuildGenesisState(genesis); !errors.Is(err, ErrInvalidGenesis) {
						t.Fatalf("reserved address role conflict was accepted: %v", err)
					}
				})
			}
		}
	}
}
