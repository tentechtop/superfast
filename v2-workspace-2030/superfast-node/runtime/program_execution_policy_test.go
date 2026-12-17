package runtime

import (
	"strings"
	"testing"

	"superfast-node/structure"
)

func TestDefaultProgramExecutionPolicyIncludesNativePrograms(t *testing.T) {
	policy, err := NewDefaultProgramExecutionPolicy(structure.DefaultBuiltinProgramIDs)
	if err != nil {
		t.Fatal(err)
	}
	if err := policy.Validate(); err != nil {
		t.Fatal(err)
	}
	fingerprint := policy.Fingerprint()
	for _, name := range []string{"system:", "token:", "stake:", "treasury_budget:"} {
		if !strings.Contains(fingerprint, name) {
			t.Fatalf("missing %s in %s", name, fingerprint)
		}
	}
}

func TestProgramExecutionPolicyFingerprintIsStable(t *testing.T) {
	programIDs := structure.DefaultBuiltinProgramIDs
	policy := ProgramExecutionPolicy{
		FixedBuiltinPrograms: []ProgramExecutionPolicyEntry{
			{Name: "token", ProgramID: programIDs.Token.String()},
			{Name: "system", ProgramID: programIDs.System.String()},
			{Name: "token", ProgramID: programIDs.Token.String()},
		},
		VirtualMachineProgramOwners: []ProgramExecutionPolicyEntry{
			{Name: "bpf_loader", ProgramID: programIDs.BPFLoader.String()},
		},
	}
	fingerprint := policy.Fingerprint()
	expectedPrefix := ProgramExecutionPolicyVersion + "|fixed_builtin=system:" + programIDs.System.String() + ",token:" + programIDs.Token.String()
	if !strings.HasPrefix(fingerprint, expectedPrefix) {
		t.Fatalf("fingerprint = %q, want prefix %q", fingerprint, expectedPrefix)
	}
}

func TestProgramExecutionPolicyRejectsFixedBridgeOverlap(t *testing.T) {
	programID := structure.DefaultBuiltinProgramIDs.Token.String()
	policy := ProgramExecutionPolicy{
		FixedBuiltinPrograms: []ProgramExecutionPolicyEntry{
			{Name: "token", ProgramID: programID},
		},
		VirtualMachineProgramOwners: []ProgramExecutionPolicyEntry{
			{Name: "bpf_loader", ProgramID: structure.DefaultBuiltinProgramIDs.BPFLoader.String()},
		},
		VirtualMachineBridgePrograms: []ProgramExecutionPolicyEntry{
			{Name: "token", ProgramID: programID},
		},
	}
	if err := policy.Validate(); err == nil {
		t.Fatal("Validate() error = nil, want fixed/vm bridge overlap rejection")
	}
}
