package posnode

import (
	"fmt"
	"superfast-node/programs/stake"
	"superfast-node/structure"
	"time"
)

func (node *posNode) buildRegisterTransaction() (structure.Transaction, error) {
	if len(node.stakerKeyPair.PrivateKey) == 0 {
		return structure.Transaction{}, fmt.Errorf("posnode: auto register requires local staker private key")
	}
	instruction, err := stake.NewRegisterValidatorInstructionWithBLS(node.consensusKeyPair.PublicKey, node.blsKeyPair.PublicKey, node.peerKeyPair.peerID, 0, node.config.StakeLamports)
	if err != nil {
		return structure.Transaction{}, err
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		return structure.Transaction{}, err
	}
	transaction := structure.Transaction{
		Accounts: []structure.AccountMeta{
			{PublicKey: node.stakerKeyPair.PublicKey, IsSigner: true, IsWritable: true},
			{PublicKey: node.validatorKeyPair.PublicKey, IsSigner: false, IsWritable: true},
			{PublicKey: structure.DefaultBuiltinProgramIDs.Stake, IsSigner: false, IsWritable: false},
		},
		Instructions: []structure.CompiledInstruction{{
			ProgramIDIndex: 2,
			AccountIndexes: []uint8{0, 1},
			Data:           data,
		}},
		RecentBlockhash: node.ledger.Head().BlockHash,
		SubmitTime:      time.Now().UnixMilli(),
	}
	return transaction.Sign(map[structure.PublicKey][]byte{node.stakerKeyPair.PublicKey: node.stakerKeyPair.PrivateKey})
}
