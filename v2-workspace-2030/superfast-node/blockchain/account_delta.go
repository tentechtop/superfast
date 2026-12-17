package blockchain

import (
	"bytes"
	"fmt"

	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

// appendAccountDeltaOps updates the current-account materialization only. Block
// checkpoints retain their full historical format. The caller includes these
// operations in the same atomic durable batch as the block, indexes and head.
func appendAccountDeltaOps(operations *[]database.DBOperation, previous, next consensus.ChainState) error {
	capacity := len(previous.Accounts)
	if len(next.Accounts) > capacity {
		capacity = len(next.Accounts)
	}
	// Positive entries are previous-state indices + 1. Negative entries mark an
	// address already seen in next, so one map also rejects duplicate addresses.
	positions := make(map[structure.PublicKey]int, capacity)
	for index, account := range previous.Accounts {
		if _, exists := positions[account.Address]; exists {
			return fmt.Errorf("%w: duplicate previous account %s", ErrInvalidCommit, account.Address.String())
		}
		positions[account.Address] = index + 1
	}
	var delta []database.DBOperation
	for _, account := range next.Accounts {
		position := positions[account.Address]
		if position < 0 {
			return fmt.Errorf("%w: duplicate next account %s", ErrInvalidCommit, account.Address.String())
		}
		if err := account.Account.Validate(); err != nil {
			return fmt.Errorf("blockchain: validate account delta: %w", err)
		}
		positions[account.Address] = -1
		if position > 0 && accountsEqual(previous.Accounts[position-1].Account, account.Account) {
			continue
		}
		encoded, err := account.Account.MarshalBinary()
		if err != nil {
			return fmt.Errorf("blockchain: marshal account delta: %w", err)
		}
		delta = append(delta, database.NewUpdateOperation(database.TableAccount, bytes.Clone(account.Address[:]), encoded))
	}
	// Iterate the original slice to keep operation order independent of Go's map
	// iteration order, and explicitly delete accounts absent from the next state.
	for _, account := range previous.Accounts {
		if positions[account.Address] > 0 {
			delta = append(delta, database.NewDeleteOperation(database.TableAccount, bytes.Clone(account.Address[:])))
		}
	}
	// A validation failure above never appends a partially built delta.
	*operations = append(*operations, delta...)
	return nil
}

func accountsEqual(left, right structure.Account) bool {
	return left.Lamports == right.Lamports &&
		left.Owner == right.Owner &&
		left.Executable == right.Executable &&
		left.RentEpoch == right.RentEpoch &&
		bytes.Equal(left.Data, right.Data)
}
