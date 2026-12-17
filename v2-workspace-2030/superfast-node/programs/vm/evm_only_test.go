package vmprogram

import (
	"errors"
	"reflect"
	"testing"

	"superfast-node/runtime"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

func TestEVMOnlyAdapterRejectsEveryHistoricalTemplateWithoutMutation(t *testing.T) {
	for name, build := range map[string]func() ([]byte, error){
		"erc20_like": ERC20LikeContractProgramData, "nft": NFTContractProgramData,
		"fundraiser": FundraiserProgramData, "market": MarketProgramData,
		"reward": RewardProgramData, "rwa": RWAProgramData, "stablecoin": StablecoinProgramData,
		"archived_stake_syscall": func() ([]byte, error) { return ovm.EncodeBytecode([]byte{0x04, 0x12, 0x27, 0, 0, 0, 0, 0, 0, 0}) },
	} {
		t.Run(name, func(t *testing.T) {
			data, err := build()
			if err != nil {
				t.Fatal(err)
			}
			program := testPublicKey(220)
			accounts := map[structure.PublicKey]structure.Account{program: {Owner: structure.DefaultBuiltinProgramIDs.BPFLoader, Executable: true, Lamports: 100_000_000, Data: data}}
			before := cloneStructureAccounts(accounts)
			context := runtime.InstructionContext{Instruction: structure.CompiledInstruction{ProgramIDIndex: 0}, Message: structure.ResolvedMessage{AccountKeys: []structure.PublicKey{program}}, Accounts: accounts, BuiltinPrograms: structure.DefaultBuiltinProgramIDs}
			err = NewProgram(structure.DefaultBuiltinProgramIDs.BPFLoader, ovm.Runtime{Executor: ovm.EVMExecutor{}, Loader: ovm.BytecodeLoader{}}).Execute(context)
			if !errors.Is(err, ovm.ErrInvalidProgram) {
				t.Fatalf("historical template executed: %v", err)
			}
			if !reflect.DeepEqual(before, accounts) {
				t.Fatal("rejected legacy invocation changed accounts")
			}
		})
	}
}
