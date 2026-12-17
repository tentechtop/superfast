package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func (ledger *Ledger) persistGenesisLocked(state consensus.ChainState, head Head) error {
	operations := make([]database.DBOperation, 0, len(state.Accounts)*2+3)
	for _, account := range state.Accounts {
		accountBytes, err := account.Account.MarshalBinary()
		if err != nil {
			return fmt.Errorf("blockchain: marshal genesis account: %w", err)
		}
		operations = append(operations,
			database.NewUpdateOperation(database.TableAccount, account.Address[:], accountBytes),
			database.NewUpdateOperation(database.TableCheckpoint, stateAccountKey(head.BlockHash, account.Address), accountBytes),
		)
	}
	headBytes, err := marshalHead(head)
	if err != nil {
		return err
	}
	operations = append(operations,
		database.NewUpdateOperation(database.TableHeightToHash, uint64Key(head.Height), head.BlockHash[:]),
		database.NewUpdateOperation(database.TableHashToHeight, head.BlockHash[:], uint64Key(head.Height)),
		database.NewUpdateOperation(database.TableChain, chainHeadKey, headBytes),
	)
	return ledger.db.DataTransaction(operations)
}

func (ledger *Ledger) persistStateLocked(state consensus.ChainState) error {
	operations := make([]database.DBOperation, 0, len(state.Accounts))
	for _, account := range state.Accounts {
		accountBytes, err := account.Account.MarshalBinary()
		if err != nil {
			return fmt.Errorf("blockchain: marshal genesis account: %w", err)
		}
		operations = append(operations, database.NewUpdateOperation(database.TableAccount, account.Address[:], accountBytes))
	}
	return ledger.db.DataTransaction(operations)
}

func (ledger *Ledger) persistHeadLocked(head Head) error {
	headBytes, err := marshalHead(head)
	if err != nil {
		return err
	}
	return ledger.db.Put(database.TableChain, chainHeadKey, headBytes)
}

func loadState(db database.Snapshotter) (consensus.ChainState, error) {
	readTx, err := db.BeginReadTransaction()
	if err != nil {
		return consensus.ChainState{}, fmt.Errorf("blockchain: begin state read snapshot: %w", err)
	}
	defer readTx.Close()
	return loadStateFromReader(readTx)
}

func loadStateFromReader(readTx database.PrefixReader) (consensus.ChainState, error) {
	values, err := readTx.PrefixQuery(database.TableAccount, nil)
	if err != nil {
		return consensus.ChainState{}, fmt.Errorf("blockchain: load accounts: %w", err)
	}
	accounts := make([]structure.AddressedAccount, 0, len(values))
	for _, value := range values {
		address, err := structure.NewPublicKey(value.Key)
		if err != nil {
			return consensus.ChainState{}, fmt.Errorf("blockchain: load account address: %w", err)
		}
		account, err := structure.UnmarshalAccountBinary(value.Value)
		if err != nil {
			return consensus.ChainState{}, fmt.Errorf("blockchain: load account: %w", err)
		}
		accounts = append(accounts, structure.AddressedAccount{Address: address, Account: account})
	}
	return consensus.ChainState{Accounts: accounts}, nil
}

func normalizeLedgerConfig(config LedgerConfig) LedgerConfig {
	if config.FinalityDepth == 0 {
		config.FinalityDepth = DefaultFinalityDepth
	}
	return config
}

func validateStateRootMatchesHead(state consensus.ChainState, head Head) error {
	stateRoot, err := state.RootHash()
	if err != nil {
		return fmt.Errorf("blockchain: hash loaded state: %w", err)
	}
	if stateRoot != head.StateRoot {
		return fmt.Errorf("%w: loaded state root %s does not match head %s", ErrInvalidCommit, stateRoot.String(), head.StateRoot.String())
	}
	return nil
}

func recoverLoadedStateFromSnapshot(db stateRecoveryStore, head Head, state consensus.ChainState) (consensus.ChainState, bool, error) {
	if err := validateStateRootMatchesHead(state, head); err == nil {
		return state, false, nil
	}
	readTx, err := db.BeginReadTransaction()
	if err != nil {
		return consensus.ChainState{}, false, fmt.Errorf("blockchain: begin state recovery snapshot: %w", err)
	}
	defer readTx.Close()
	recoveredState, err := loadStateSnapshot(readTx, head.BlockHash)
	if err != nil {
		return consensus.ChainState{}, false, err
	}
	if len(recoveredState.Accounts) == 0 {
		return consensus.ChainState{}, false, fmt.Errorf("%w: head state snapshot not found", ErrInvalidCommit)
	}
	if err := validateStateRootMatchesHead(recoveredState, head); err != nil {
		return consensus.ChainState{}, false, err
	}
	operations := make([]database.DBOperation, 0, len(recoveredState.Accounts))
	if err := appendAccountSnapshotImportOps(db, &operations, recoveredState); err != nil {
		return consensus.ChainState{}, false, err
	}
	if err := db.DataTransaction(operations); err != nil {
		return consensus.ChainState{}, false, fmt.Errorf("blockchain: commit recovered state: %w", err)
	}
	return recoveredState, true, nil
}
