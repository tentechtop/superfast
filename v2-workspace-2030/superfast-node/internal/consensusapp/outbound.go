package consensusapp

import (
	"context"
	"time"

	"superfast-node/consensus"
	"superfast-node/internal/outbound"
)

func newOutbox(delayMillis, maxWireBytes int) (*outbound.Queue, error) {
	return outbound.New(outbound.Limits{
		Messages:       16,
		Bytes:          2 * maxWireBytes,
		RetryInterval:  250 * time.Millisecond,
		AttemptTimeout: outboundBudget(delayMillis),
	})
}

func outboundBudget(delayMillis int) time.Duration {
	// Clamp before multiplying so even unnormalized configuration cannot
	// overflow a duration or remove cancellation from the transport path.
	if delayMillis >= 500 {
		return 2 * time.Second
	}
	if delayMillis <= 62 {
		return 250 * time.Millisecond
	}
	return 4 * time.Duration(delayMillis) * time.Millisecond
}

func (driver *Service) queueOutbound(ctx context.Context, targets []consensus.ValidatorID, packet Packet, now time.Time) error {
	encoded, err := driver.ports.Codec.Encode(packet)
	if err != nil {
		return err
	}
	routes := make([]string, len(targets))
	for index, target := range targets {
		routes[index] = string(target)
	}
	// The transport acknowledges writing a message, not the remote vote or
	// certificate. Keep retransmitting the latest protocol output until the
	// driver's authenticated view/committee/finalized head makes it stale.
	message := outbound.Message{Key: packet.Kind, Targets: routes, Payload: encoded, Repeat: true}
	if err := driver.outbox.Put(message, now); err != nil {
		return err
	}
	return driver.outbox.Attempt(ctx, message.Key, now, driver.sendOutbound)
}

func (driver *Service) sendOutbound(ctx context.Context, message outbound.Message) error {
	packet, err := driver.ports.Codec.Decode(message.Payload)
	if err != nil {
		return err
	}
	if len(message.Targets) == 0 {
		return driver.broadcast(ctx, packet)
	}
	targets := make([]consensus.ValidatorID, len(message.Targets))
	for index, target := range message.Targets {
		targets[index] = consensus.ValidatorID(target)
	}
	return driver.ports.Transport.Send(ctx, driver.epoch.Snapshot, targets, packet)
}
