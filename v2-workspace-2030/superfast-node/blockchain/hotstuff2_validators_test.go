package blockchain

import (
	"encoding/binary"
	"reflect"
	"testing"

	"superfast-node/consensus"
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func h2RegisteredAccount(t *testing.T, address, key structure.PublicKey, bls []byte, amount, activation uint64) structure.AddressedAccount {
	t.Helper()
	data, err := (stake.ValidatorState{ConsensusPublicKey: key, BLSPublicKey: bls, StakerAccount: structure.PublicKey{1}, P2PPeerID: "h2-registration-test", ActiveStake: amount, Status: stake.ValidatorStatusActive, ActivationEpoch: activation}).MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	return structure.AddressedAccount{Address: address, Account: structure.Account{Owner: structure.DefaultBuiltinProgramIDs.Stake, Data: data}}
}

func TestHotStuff2CommitteeRejectsPoisonWithoutEvictingCertifiedIdentity(t *testing.T) {
	bls, err := consensus.BLSKeyPairFromSeed([]byte("committee-review"))
	if err != nil {
		t.Fatal(err)
	}
	honest := h2RegisteredAccount(t, structure.PublicKey{9}, structure.PublicKey{10}, bls.PublicKey, stake.MinimumStakeLamports, 0)
	initial, err := HotStuff2ValidatorSetFromStateAtEpoch(consensus.ChainState{Accounts: []structure.AddressedAccount{honest}}, 0, consensus.EpochSnapshot{})
	if err != nil {
		t.Fatal(err)
	}
	prior, err := consensus.NewEpochSnapshot(0, 1, 8, structure.Hash{11}, initial)
	if err != nil {
		t.Fatal(err)
	}
	attacker := h2RegisteredAccount(t, structure.PublicKey{1}, structure.PublicKey{10}, bls.PublicKey, 100*stake.MinimumStakeLamports, 1)
	newMember := h2RegisteredAccount(t, structure.PublicKey{12}, structure.PublicKey{13}, bls.PublicKey, stake.MinimumStakeLamports, 1)
	poison := h2RegisteredAccount(t, structure.PublicKey{14}, structure.PublicKey{15}, []byte{0xff}, stake.MinimumStakeLamports, 1)
	missing := h2RegisteredAccount(t, structure.PublicKey{16}, structure.PublicKey{17}, nil, stake.MinimumStakeLamports, 1)
	state := consensus.ChainState{Accounts: []structure.AddressedAccount{attacker, poison, newMember, missing, honest}}
	set, err := HotStuff2ValidatorSetFromStateAtEpoch(state, 1, prior)
	if err != nil {
		t.Fatal(err)
	}
	validators := set.Validators()
	if len(validators) != 2 {
		t.Fatalf("valid members lost: %+v", validators)
	}
	for _, value := range validators {
		if value.ConsensusPublicKey == structure.PublicKey([32]byte{10}) && value.AccountAddress != honest.Address {
			t.Fatal("copied identity replaced certified account")
		}
	}
	for i, j := 0, len(state.Accounts)-1; i < j; i, j = i+1, j-1 {
		state.Accounts[i], state.Accounts[j] = state.Accounts[j], state.Accounts[i]
	}
	reordered, err := HotStuff2ValidatorSetFromStateAtEpoch(state, 1, prior)
	if err != nil || !reflect.DeepEqual(validators, reordered.Validators()) {
		t.Fatalf("committee depends on state iteration order: %v", err)
	}
	if _, err := ValidatorSetFromStateAtEpoch(state, 1); err == nil {
		t.Fatal("legacy conversion rules unexpectedly changed")
	}
}

func TestHotStuff2CommitteeCapacityPreservesCertifiedMembers(t *testing.T) {
	bls, err := consensus.BLSKeyPairFromSeed([]byte("committee-capacity-review"))
	if err != nil {
		t.Fatal(err)
	}
	honest := h2RegisteredAccount(t, structure.PublicKey{255}, structure.PublicKey{255}, bls.PublicKey, stake.MinimumStakeLamports, 0)
	set, err := HotStuff2ValidatorSetFromStateAtEpoch(consensus.ChainState{Accounts: []structure.AddressedAccount{honest}}, 0, consensus.EpochSnapshot{})
	if err != nil {
		t.Fatal(err)
	}
	prior, err := consensus.NewEpochSnapshot(0, 1, 8, structure.Hash{20}, set)
	if err != nil {
		t.Fatal(err)
	}
	state := consensus.ChainState{Accounts: []structure.AddressedAccount{honest}}
	for index := uint64(1); index <= 2050; index++ {
		var address, key structure.PublicKey
		binary.LittleEndian.PutUint64(address[:], index)
		address[8] = 1
		binary.LittleEndian.PutUint64(key[:], index)
		key[8] = 2
		state.Accounts = append(state.Accounts, h2RegisteredAccount(t, address, key, bls.PublicKey, 2*stake.MinimumStakeLamports, 1))
	}
	selected, err := HotStuff2ValidatorSetFromStateAtEpoch(state, 1, prior)
	if err != nil {
		t.Fatal(err)
	}
	if len(selected.Validators()) != 2048 {
		t.Fatal("committee exceeds H2 capacity")
	}
	found := false
	for _, value := range selected.Validators() {
		found = found || value.AccountAddress == honest.Address
	}
	if !found {
		t.Fatal("new registrations evicted certified member")
	}
}
