package rpc

import (
	"encoding/json"
	"testing"
)

func TestStakeUnlockSchemaKeepsEpochAndUnixForSelfAndDelegation(t *testing.T) {
	for _, deadline := range []uint64{0, 1_800_604_801} {
		value := ValidatorInfo{UnlockEpoch: 8, UnlockUnix: deadline, Delegations: []DelegationInfo{{UnlockEpoch: 9, UnlockUnix: deadline}}}
		data, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		var decoded struct {
			Epoch       uint64  `json:"unlock_epoch"`
			Unix        *uint64 `json:"unlock_unix"`
			Delegations []struct {
				Epoch uint64  `json:"unlock_epoch"`
				Unix  *uint64 `json:"unlock_unix"`
			} `json:"delegations"`
		}
		if err := json.Unmarshal(data, &decoded); err != nil {
			t.Fatal(err)
		}
		if decoded.Epoch != 8 || decoded.Unix == nil || *decoded.Unix != deadline || len(decoded.Delegations) != 1 || decoded.Delegations[0].Epoch != 9 || decoded.Delegations[0].Unix == nil || *decoded.Delegations[0].Unix != deadline {
			t.Fatal("self or delegation RPC omitted its persisted unlock deadline")
		}
	}
}
