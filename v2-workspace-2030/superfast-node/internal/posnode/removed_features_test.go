package posnode

import (
	"strings"
	"testing"

	"superfast-node/structure"
)

func TestRemovedPrivacyActivationConfigRejected(t *testing.T) {
	for _, value := range []string{"0", "null"} {
		_, err := decodeNodeConfig([]byte(`{"shielded_contract_calls_epoch":`+value+`}`), "unused.json")
		if err == nil || !strings.Contains(err.Error(), "unknown") || !strings.Contains(err.Error(), "shielded_contract_calls_epoch") {
			t.Fatalf("removed activation field %s = %v", value, err)
		}
	}
}

func TestRetiredProgramAbsentFromGenesisAndExecutor(t *testing.T) {
	// Retired fixed-program ID is only a negative protocol fixture.
	retired := structure.PublicKey{0x53, 0x68, 0x69, 0x65, 0x6c, 0x64, 0x65, 0x64, 0x50, 0x6f, 0x6f, 0x6c, 0x50, 0x72, 0x6f, 0x67, 0x72, 0x61, 0x6d, 0x56, 0x32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2}
	node, _, _ := newRPCIntegrationTestNode(t)
	if structure.DefaultBuiltinProgramIDs.IsBuiltinProgram(retired) {
		t.Fatal("retired ID remains a builtin")
	}
	if _, ok := node.executor.Programs.Spec(retired); ok {
		t.Fatal("retired handler remains registered")
	}
	if strings.Contains(node.executor.ProgramExecutionPolicy.Fingerprint(), retired.String()) {
		t.Fatal("retired ID remains in the execution policy")
	}
	for _, account := range node.ledger.State().Accounts {
		if account.Address == retired || account.Account.Owner == retired {
			t.Fatal("genesis still creates or funds retired program state")
		}
	}
}
