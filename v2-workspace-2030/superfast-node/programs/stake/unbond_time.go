package stake

import (
	"fmt"
	"superfast-node/runtime"
)

func (state ValidatorState) hasTimedUnlocks() bool {
	if state.UnlockUnix != 0 {
		return true
	}
	for _, delegation := range state.Delegations {
		if delegation.UnlockUnix != 0 {
			return true
		}
	}
	return false
}

func extendUnbondTime(deadline *uint64, context runtime.InstructionContext) error {
	if context.MinimumUnbondSeconds == 0 {
		return nil
	}
	if context.BlockTimestampUnix <= 0 || context.MinimumUnbondSeconds >= uint64(^uint64(0)>>1)-uint64(context.BlockTimestampUnix) {
		return fmt.Errorf("stake: signed block time or unbond delay is invalid")
	}
	// The context is floor(block milliseconds/1000). One extra second prevents
	// the minimum duration from being shortened by up to 999ms at either edge.
	next := uint64(context.BlockTimestampUnix) + context.MinimumUnbondSeconds + 1
	if next > *deadline {
		*deadline = next
	}
	return nil
}

func unbondTimeMature(deadline uint64, context runtime.InstructionContext) bool {
	if deadline == 0 {
		return context.MinimumUnbondSeconds == 0
	}
	return context.BlockTimestampUnix > 0 && uint64(context.BlockTimestampUnix) >= deadline
}
