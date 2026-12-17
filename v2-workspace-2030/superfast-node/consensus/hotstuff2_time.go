package consensus

import (
	"fmt"
	"time"
)

// ValidateHotStuff2Timestamp is independent of the replaying machine's clock.
// Millisecond equality is allowed because blocks are not paced by a fixed slot.
func ValidateHotStuff2Timestamp(timestamp, parentTimestamp, genesisTimestamp int64) error {
	if timestamp < 0 || parentTimestamp < 0 || genesisTimestamp < 0 {
		return fmt.Errorf("hotstuff2: negative block timestamp")
	}
	if timestamp < genesisTimestamp {
		return fmt.Errorf("hotstuff2: block timestamp precedes genesis")
	}
	if timestamp < parentTimestamp {
		return fmt.Errorf("hotstuff2: block timestamp precedes parent")
	}
	return nil
}

// ValidateHotStuff2ProposalTime adds an online voting bound. Historical block
// synchronization uses only ValidateHotStuff2Timestamp, never today's wall clock.
func ValidateHotStuff2ProposalTime(timestamp, parentTimestamp, genesisTimestamp int64, now time.Time, maxFutureDrift time.Duration) error {
	if err := ValidateHotStuff2Timestamp(timestamp, parentTimestamp, genesisTimestamp); err != nil {
		return err
	}
	if maxFutureDrift < 0 || now.UnixMilli() < 0 {
		return fmt.Errorf("hotstuff2: invalid proposal clock configuration")
	}
	if timestamp > now.Add(maxFutureDrift).UnixMilli() {
		return fmt.Errorf("hotstuff2: proposal timestamp exceeds allowed clock drift")
	}
	return nil
}
