package blockchain

import (
	"superfast-node/consensus"
	"superfast-node/structure"
	"superfast-node/utils"
)

func cloneState(state consensus.ChainState) consensus.ChainState {
	accounts := make([]structure.AddressedAccount, len(state.Accounts))
	for index, account := range state.Accounts {
		accounts[index] = account.Clone()
	}
	return consensus.ChainState{Accounts: accounts}
}

func normalizeContractProgramLimit(limit int) int {
	if limit <= 0 {
		return DefaultContractProgramListLimit
	}
	if limit > MaxContractProgramListLimit {
		return MaxContractProgramListLimit
	}
	return limit
}

func contractProgramRecord(address structure.PublicKey, account structure.Account) ContractProgramRecord {
	return ContractProgramRecord{
		Address:    address,
		Owner:      account.Owner,
		Lamports:   account.Lamports,
		DataLength: account.DataLen(),
		CodeHash:   utils.SHA256Hex(account.DataBytes()),
		RentEpoch:  account.RentEpoch,
	}
}
